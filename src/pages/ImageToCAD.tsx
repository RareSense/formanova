import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import { Helmet } from "react-helmet-async";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AnimatePresence, motion } from "framer-motion";
import { useAuth } from "@/contexts/AuthContext";
import CadWorkspaceLayout from "@/components/text-to-cad/CadWorkspaceLayout";
import { useCadBreakpoint, useCadCanHover } from "@/hooks/use-cad-breakpoint";
import { isCadUploadEnabled } from "@/lib/feature-flags";
import { runMicroBenchmark } from "@/lib/gpu-detect";
import { useImageToCADWorkflow } from "@/hooks/useImageToCADWorkflow";
import { useCADMeshEditor } from "@/hooks/useCADMeshEditor";
import { useReferenceImages } from "@/hooks/useReferenceImages";
import { useNotificationEmail } from "@/hooks/useNotificationEmail";
import { useCadArtifactDownloads } from "@/hooks/useCadArtifactDownloads";
import { useCadAutoRotate } from "@/hooks/useCadAutoRotate";
import CadResultActions from "@/components/text-to-cad/CadResultActions";
import { useFixMyCadDraft, useFixMyCadEntry } from "@/hooks/useFixMyCadEntry";
import CadVersionNote from "@/components/text-to-cad/CadVersionNote";
import OnePhotoConfirm from "@/components/text-to-cad/OnePhotoConfirm";
import CadStatusDialog from '@/components/text-to-cad/CadStatusDialog';
import { trackCadStudioOpen, trackCadReferenceUploaded } from "@/lib/posthog-events";
import { useCADKeyboardShortcuts } from "@/hooks/use-cad-keyboard-shortcuts";

import ImagePromptScreen from "@/components/text-to-cad/ImagePromptScreen";
import DesignEditor from "@/components/create-cad/DesignEditor";
import { useEditBeforeCad } from "@/hooks/useEditBeforeCad";
import LeftPanel from "@/components/text-to-cad/LeftPanel";
import MeshPanel from "@/components/text-to-cad/MeshPanel";
import CADCanvas from "@/components/text-to-cad/CADCanvas";
import type { CADCanvasHandle } from "@/components/text-to-cad/CADCanvas";
import CADRuntimeErrorBoundary from "@/components/cad/CADRuntimeErrorBoundary";
import ViewportDisplayMenu from "@/components/text-to-cad/ViewportDisplayMenu";
import KeyboardShortcutsPanel from "@/components/text-to-cad/KeyboardShortcutsPanel";
import GenerationProgress from "@/components/text-to-cad/GenerationProgress";
import { ViewportToolbar, ViewportSideTools } from "@/components/text-to-cad/ViewportOverlays";
import GemToggle from "@/components/text-to-cad/QualityToggle";
import { getRefractionSupport, recordRefractionCrash, clearRefractionCrash } from "@/lib/gpu-detect";
import type { GemMode } from "@/components/text-to-cad/CADCanvas";
import { RING_CAD_DEFAULT_TIER, type CadJewelryType } from "@/lib/ring-cad-nurbs-api";
import { recordStudioVisit } from '@/lib/studio-preference';
import { useCadRestoreFromUrl } from "@/hooks/useCadRestoreFromUrl";
import { useCadMetal } from "@/hooks/useCadMetal";
import TechSpecSection, { hasSpecSheet } from "@/components/spec-sheet/TechSpecSection";
import MetalWeightStep from "@/components/metal-weight/MetalWeightStep";
import WeightCard from "@/components/metal-weight/WeightCard";
import { metalWeightLine } from "@/lib/metal-weight/format";
import { EMPTY_METAL_REQUEST, metalRequestPayload, type MetalRequest } from "@/lib/metal-weight/request";

/** Touch gizmos are too fiddly on a phone: the view only orbits there. */
const PHONE_TRANSFORM_MODES = ["orbit"] as const;

export default function ImageToCAD() {
  // Counts towards which studio this user lands in after sign-in. The
  // workspaces are counted rather than the hub pages so both sides are
  // measured the same way: where the work happens, not where you browse.
  useEffect(() => { recordStudioVisit('cad'); }, []);

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const notificationEmail = useNotificationEmail(user?.email);
  const showCadUpload = isCadUploadEnabled(user?.email);

  const [model] = useState("gemini");
  // Customers always run the default (GPT-6 Astra, OpenAI direct); admins pick the model.
  const activeTier = RING_CAD_DEFAULT_TIER;
  const {
    referenceImages,
    referenceImagePreviewUrls,
    addReferenceImages: addReferenceImagesRaw,
    removeReferenceImage,
    replaceReferenceImages,
    clearReferenceImages,
  } = useReferenceImages();
  /** Wraps the shared uploader so the analytics live at this page's boundary
   *  rather than inside useReferenceImages, which knows nothing about CAD. */
  const addReferenceImages = useCallback((files: File[]) => {
    if (files.length) {
      trackCadReferenceUploaded({
        source: 'image-to-cad',
        image_count: files.length,
        total_after_add: referenceImages.length + files.length,
      });
    }
    addReferenceImagesRaw(files);
  }, [addReferenceImagesRaw, referenceImages.length]);

  const [transformMode, setTransformMode] = useState("orbit");
  const layoutMode = useCadBreakpoint();
  const canHover = useCadCanHover();
  /** A sheet or drawer is open: keyboard shortcuts pause so keys never act on parts behind it. */
  const [panelsOpen, setPanelsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [displayMenuOpen, setDisplayMenuOpen] = useState(false);
  const [magicTexturing, setMagicTexturing] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const refractionSupport = useMemo(() => getRefractionSupport(), []);
  const [gemMode, setGemMode] = useState<GemMode>(() => (refractionSupport.safe ? "refraction" : "simple"));
  const [workspaceActive, setWorkspaceActive] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [jewelryType, setJewelryType] = useState<CadJewelryType | null>(null);
  /** The "Metal & weight" step: sent as payload.material and payload.weight_target. */
  const [metalRequest, setMetalRequest] = useState<MetalRequest>(EMPTY_METAL_REQUEST);
  const metalPayload = useMemo(() => metalRequestPayload(metalRequest), [metalRequest]);

  const canvasRef = useRef<CADCanvasHandle>(null);

  const editor = useCADMeshEditor({ canvasRef, transformMode, setTransformMode });

  /** Presentation-only camera orbit; see useCadAutoRotate. */
  const autoRotate = useCadAutoRotate();

  /** Radial explode view; display only, see src/lib/cad-explode.ts. */
  const [exploded, setExploded] = useState(false);

  const activateWorkspace = useCallback(() => setWorkspaceActive(true), []);

  const [isRestoringFromUrl] = useState(
    () => Boolean(searchParams.get('workflow_id')?.trim() || searchParams.get('glb')),
  );

  const workflow = useImageToCADWorkflow({
    clientFlow: "image",
    model,
    prompt,
    referenceImages,
    tier: activeTier,
    jewelryType: jewelryType ?? undefined,
    material: metalPayload.material,
    weightTarget: metalPayload.weightTarget,
    cadRoute: '/image-to-cad',
    // Read once, at first render, so arriving from the result email
    // paints the loading state instead of an empty workspace.
    restoringFromUrl: isRestoringFromUrl,
    onWorkspaceActivate: activateWorkspace,
  });

  // One metal choice for the page: the weight table, the download line and the
  // Material panel's "All metal parts" (which it keeps in step with the look).
  const { view: weightView, chooseLook, look: metalLook } = useCadMetal(workflow.metalWeight, editor.handleApplyMetalToAll);
  const metalStep = <MetalWeightStep value={metalRequest} onChange={setMetalRequest} disabled={workflow.isGenerating} />;

  // Edit before CAD: the choice under the upload and the editor window.
  const editBeforeCad = useEditBeforeCad({
    model,
    tier: activeTier,
    referenceImages,
    replaceReferenceImages,
    startCad: workflow.simulateGeneration,
    isGenerating: workflow.isGenerating || workflow.isStarting,
  });

  // A new model starts assembled.
  useEffect(() => { setExploded(false); }, [workflow.glbUrl]);

  // One photo leaves the other sides to guesswork: ask once per press before making the CAD.
  const [onePhotoOpen, setOnePhotoOpen] = useState(false);
  const generateFromPhotos = () => {
    if (referenceImages.length === 1) setOnePhotoOpen(true);
    else workflow.simulateGeneration();
  };

  useEffect(() => { runMicroBenchmark(); }, []);

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  // A ring opened from history shows the description it was made from. A run
  // that used none leaves this null, and the panel shows no prompt at all
  // rather than an empty box implying the user forgot to type something.
  useEffect(() => {
    if (workflow.restoredPrompt && !prompt) setPrompt(workflow.restoredPrompt);
  }, [workflow.restoredPrompt]); // eslint-disable-line react-hooks/exhaustive-deps -- runs when a restore resolves, and must not fight the user's own typing afterwards

  // What the left panel shows: this session's uploads, or, for a ring opened
  // from history, the photos that run was actually made from.
  const panelReferenceUrls = referenceImagePreviewUrls.length > 0
    ? referenceImagePreviewUrls
    : workflow.restoredReferenceUrls;

  // Phones offer Orbit only; never leave a Move/Rotate/Scale gizmo behind on one.
  useEffect(() => { if (layoutMode === "phone") setTransformMode("orbit"); }, [layoutMode]);

  // Boot directly into the workspace from a stable workflow result link. The
  // optional GLB param renders eagerly; the workflow id restores the full
  // result, including the machinable 3DM, after refresh/new session.
  useCadRestoreFromUrl({
    cadRoute: '/image-to-cad',
    restoreCompletedWorkflow: workflow.restoreCompletedWorkflow,
    onFailure: () => toast.error('Could not load this CAD result'),
  });

  // Top of the CAD funnel. Fires once per page entry so drop-off between
  // landing here and pressing Generate is measurable, matching studio_open in
  // the photoshoot flow.
  useEffect(() => {
    trackCadStudioOpen({ source: 'image-to-cad' });
  }, []);

  // Depend only on the stable setter this uses, not the whole `workflow`
  // object (a fresh literal every render) — see TextToCAD.tsx's handleModelReady
  // for why a `[workflow]` dependency here causes CADCanvas to re-fire this
  // callback (and reprocess the mesh, causing flicker) on unrelated re-renders.
  const handleModelReady = useCallback(() => {
    workflow.setIsModelLoading(false);
    // Only for a ring this page just made: opening one from history or
    // clicking another version also lands here, and announcing a generation
    // that did not happen is worse than saying nothing.
    if (workflow.consumeGeneratedToast()) toast.success("Ring generated successfully");
  }, [workflow.setIsModelLoading, workflow.consumeGeneratedToast]);

  const handleReset = useCallback(() => {
    workflow.resetWorkflow();
    editor.resetMeshEditor();
  }, [workflow, editor]);

  /**
   * Downloads hand back exactly what the backend produced. The GLB used to be
   * a GLTFExporter re-encode of the live scene, which rewrites materials and
   * renders differently from both the viewport and the backend's own file;
   * scene export now happens only through exportEdited, which the menu offers
   * only once the user has actually edited something.
   */
  const downloads = useCadArtifactDownloads({
    threedmUrl: workflow.threedmArtifact?.url,
    viewerThreedmUrl: workflow.viewerThreedmUrl,
    glbUrl: workflow.glbUrl,
    stlUrls: workflow.stlArtifacts.map(artifact => artifact.url),
    stepUrls: workflow.stepArtifacts.map(artifact => artifact.url),
    exportEditedBlob: () => canvasRef.current?.exportSceneBlob() ?? Promise.resolve(undefined),
    source: 'image-to-cad',
  });

  /** An edit exists only once something has been pushed onto the undo stack,
   *  so an unedited model never offers an export identical to the plain GLB. */
  const hasEdits = editor.undoStack.length > 0;

  const fixMyCad = useFixMyCadEntry(user?.email, user?.id, workflow.selectedVersionId, workflow.improveFromLatestVersion);
  const fixMyCadDraft = useFixMyCadDraft(user?.id, workflow.selectedVersionId, user?.email);

  // Same visibility rule the download carried in the toolbar before the move:
  // hidden mid-regeneration, not just mid-initial-generation.
  const resultActions = workflow.hasModel && !workflow.isGenerating && !workflow.isModelLoading && (
    <CadResultActions
      layout={layoutMode === "phone" ? "row" : "overlay"}
      isBusy={downloads.isBusy}
      onDownloadThreedm={workflow.threedmArtifact ? downloads.downloadThreedm : undefined}
      onDownloadGlb={workflow.glbUrl ? downloads.downloadGlb : undefined}
      onDownloadViewerThreedm={workflow.viewerThreedmUrl ? downloads.downloadViewerThreedm : undefined}
      onDownloadStl={workflow.stlArtifacts.length ? downloads.downloadStl : undefined}
      onDownloadStep={workflow.stepArtifacts.length ? downloads.downloadStep : undefined}
      metalWeightLine={metalWeightLine(weightView.source, weightView.alloy)}
      onExportEdited={hasEdits ? downloads.exportEdited : undefined}
      versionDownloads={workflow.versionDownloads}
      latestVersionLabel={workflow.latestVersionLabel}
      onImproveFromVersion={workflow.improveFromLatestVersion}
      improveDisabled={!workflow.canImproveLatestVersion}
      improveExhausted={workflow.improveExhausted}
      improveRetired={workflow.improveRetired}
      onFixMyCad={fixMyCad.press}
      fixMyCadDraft={fixMyCadDraft}
    />
  );

  useCADKeyboardShortcuts({
    onUndo: editor.handleUndo,
    onRedo: editor.handleRedo,
    onDelete: () => editor.handleSceneAction("delete"),
    onDuplicate: () => editor.handleSceneAction("duplicate"),
    onSelectAll: () => editor.setMeshes((prev) => prev.map((m) => ({ ...m, selected: true }))),
    onDeselectAll: () => editor.setMeshes((prev) => prev.map((m) => ({ ...m, selected: false }))),
    onSetTransformMode: setTransformMode,
    onToggleWireframe: editor.toggleWireframe,
    onToggleShortcutsPanel: () => setShortcutsOpen((p) => !p),
    onCopy: editor.handleCopy,
    onPaste: editor.handlePaste,
    onCut: editor.handleCut,
    onResetTransform: () => editor.handleSceneAction("reset-transform"),
    enabled: workspaceActive && !panelsOpen,
  });

  // ── Phase 1: Initial prompt screen ──
  if (!workspaceActive) {
    return (
      <div className="min-h-[calc(100vh-5rem)] flex bg-background" tabIndex={0}>
        <ImagePromptScreen
          model={model}
          tier={activeTier}
          prompt={prompt}
          setPrompt={setPrompt}
          jewelryType={jewelryType}
          setJewelryType={setJewelryType}
          isGenerating={workflow.isGenerating}
          onGenerate={generateFromPhotos}
          referenceImagePreviewUrls={panelReferenceUrls}
          onAddReferenceImages={(files) => { editBeforeCad.picturesChanged(); addReferenceImages(files); }}
          onRemoveReferenceImage={(index) => { editBeforeCad.picturesChanged(); removeReferenceImage(index); }}
          onReplaceReferenceImages={replaceReferenceImages}
          onEditFirst={editBeforeCad.openEditor}
          designUse={editBeforeCad.designUse}
          onDesignUseChange={editBeforeCad.setDesignUse}
          editApproved={editBeforeCad.editApproved}
          metalStep={metalStep}
          onGlbUpload={showCadUpload ? (file) => {
            setWorkspaceActive(true);
            workflow.setHasModel(true);
            workflow.setIsModelLoading(true);
            workflow.setProgressStep("_loading");
            const url = URL.createObjectURL(file);
            workflow.setGlbUrl(url);
            // Local demo recording build only (.env.local): the uploaded GLB's native 3DM,
            // served from public/demo, so the 3DM download button shows the real Rhino file.
            const demo3dm = import.meta.env.VITE_DEMO_3DM_URL;
            if (import.meta.env.VITE_DEMO_NO_AUTH === 'true' && demo3dm) {
              workflow.setThreedmArtifact({ uri: demo3dm, url: demo3dm, type: 'model/3dm', bytes: 0, sha256: '' });
            }
          } : undefined}
        />
        <OnePhotoConfirm
          open={onePhotoOpen}
          onAddPhotos={() => setOnePhotoOpen(false)}
          onContinue={() => { setOnePhotoOpen(false); workflow.simulateGeneration(); }}
        />
        <DesignEditor
          {...editBeforeCad.editorProps}
          jewelryType={jewelryType}
          dimensions={prompt}
          onDimensions={setPrompt}
          metalStep={metalStep}
        />
        {fixMyCad.element}
      </div>
    );
  }

  // ── Phase 2: Full workspace with resizable panels ──
  return (
    <>
      {fixMyCad.element}
      <Helmet>
        <title>CAD from Image | FormaNova</title>
        <meta name="description" content="Upload a sketch or reference image and convert it into a 3D CAD model with AI-powered accuracy. Works for rings, necklaces, bracelets, earrings and more." />
        <link rel="canonical" href="/image-to-cad" />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
    <CadWorkspaceLayout
      mode={layoutMode}
      hasModel={workflow.hasModel}
      isFullscreen={isFullscreen}
      onPanelsOpenChange={setPanelsOpen}
      before={<CadStatusDialog notice={workflow.statusNotice} onClose={workflow.dismissStatusNotice} />}
      leftLabel={workflow.versions?.length ? "Versions" : "References"}
      left={
            <LeftPanel
              model={model} setModel={() => {}}
              prompt={prompt} setPrompt={setPrompt}
              isGenerating={workflow.isGenerating}
              hasModel={workflow.hasModel}
              onGenerate={workflow.simulateGeneration}
              magicTexturing={magicTexturing}
              onMagicTexturingChange={(on) => {
                setMagicTexturing(on);
                if (on) canvasRef.current?.applyMagicTextures();
                else canvasRef.current?.removeAllTextures();
              }}
              onReset={workflow.hasModel ? handleReset : undefined}
              pageTitle="CAD from Image"
              referenceImagePreviewUrls={panelReferenceUrls}
              versions={workflow.versions}
              selectedVersionId={workflow.selectedVersionId}
              onSelectVersion={workflow.selectVersion}
              versionSpec={workflow.hasModel && !workflow.isGenerating && (
                <>
                  <WeightCard {...weightView} modelName={workflow.weightFile.modelName} versionLabel={workflow.weightFile.versionLabel} />
                  {workflow.versionDownloads && hasSpecSheet(workflow.versionDownloads.downloads) && (
                    <TechSpecSection
                      assetId={workflow.versionDownloads.assetId}
                      openFlags={workflow.versionDownloads.specSheetOpenFlags}
                      source={workflow.versionDownloads.source}
                    />
                  )}
                </>
              )}
            />
      }
      right={(section) => (
            <MeshPanel
              section={section}
              meshes={editor.meshes}
              onSelectMesh={editor.handleSelectMesh}
              onSelectFamily={editor.handleSelectFamily}
              onHoverPart={canHover ? editor.setHoveredPart : undefined}
              hoveredNames={editor.hoveredFamilyNames}
              onApplyGemToAll={editor.handleApplyGemToAll}
              onAction={editor.handleMeshAction}
              onApplyMaterial={editor.handleApplyMaterial}
              onApplyMetalToAll={chooseLook}
              metalToAllValue={metalLook}
              onSceneAction={editor.handleSceneAction}
            />
      )}
      phoneActions={layoutMode === "phone" ? resultActions : undefined}
      viewport={
          <>
            <CADRuntimeErrorBoundary resetKeys={[workflow.glbUrl, workflow.hasModel]}>
              <CADCanvas
                ref={canvasRef}
                hasModel={workflow.hasModel}
                glbUrl={workflow.glbUrl}
                additionalGlbUrls={[]}
                selectedMeshNames={editor.selectedMeshNames}
                hiddenMeshNames={editor.hiddenMeshNames}
                onMeshClick={editor.handleSelectFamily}
                onMeshDoubleClick={editor.handleSelectMesh}
                onMeshHover={canHover ? editor.setHoveredPart : undefined}
                highlightedMeshNames={editor.hoveredFamilyNames}
                transformMode={transformMode}
                onMeshesDetected={editor.handleMeshesDetected}
                onTransformStart={editor.handleTransformStart}
                onTransformEnd={editor.handleTransformEnd}
                lightIntensity={1}
                onModelReady={handleModelReady}
                magicTexturing={magicTexturing}
                qualityMode="balanced"
                gemMode={gemMode}
                onGemModeForced={(mode) => { recordRefractionCrash(); setGemMode(mode); }}
                exploded={showCadUpload && exploded}
              />
            </CADRuntimeErrorBoundary>

            {!workflow.hasModel && !workflow.isGenerating && !workflow.isModelLoading && !workflow.generationFailed && (
              <div className="absolute inset-0 z-[10] flex items-center justify-center pointer-events-none">
                <div className="text-center">
                  <div className="font-display text-2xl text-muted-foreground/40 uppercase tracking-[0.2em] mb-2">
                    Workspace Ready
                  </div>
                  <div className="font-mono text-[11px] text-muted-foreground/30 tracking-wide">
                    Your ring will appear here
                  </div>
                </div>
              </div>
            )}

            {workflow.hasModel && (
              <ViewportToolbar
                mode={transformMode}
                setMode={setTransformMode}
                transformData={editor.selectedTransform}
                onTransformChange={editor.handleNumericTransformChange}
                onResetTransform={() => editor.handleSceneAction("reset-transform")}
                compact={layoutMode === "phone"}
                modes={layoutMode === "phone" ? PHONE_TRANSFORM_MODES : undefined}
              />
            )}

            {/* Result actions, bottom center (on phones, the dock under the sheet). */}
            {layoutMode !== "phone" && resultActions}

            {/* Top-left: the note left with the model on screen, when there is one. */}
            {workflow.versionNote && workflow.hasModel && !workflow.isGenerating && !workflow.isModelLoading && (
              <CadVersionNote assetId={workflow.versionNote.assetId} text={workflow.versionNote.text} />
            )}
            {workflow.hasModel && !workflow.isGenerating && !workflow.isModelLoading && (
              <div className="absolute bottom-4 left-4 z-50">
                <GemToggle riskReason={refractionSupport.reason} visible mode={gemMode} onModeChange={(m) => { if (m === "refraction") clearRefractionCrash(); setGemMode(m); }} />
              </div>
            )}
            {workflow.hasModel && !workflow.isGenerating && !workflow.isModelLoading && (
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-1.5 font-mono text-[9px] h-[30px]">
                <div className="w-[6px] h-[6px] rounded-full flex-shrink-0 bg-green-400" />
                <span className="text-muted-foreground/60 uppercase tracking-[0.1em]">Ready</span>
              </div>
            )}

            <ViewportDisplayMenu
              visible={workflow.hasModel && !workflow.isGenerating && !workflow.isModelLoading}
              open={displayMenuOpen}
              onOpenChange={setDisplayMenuOpen}
              onSceneAction={editor.handleSceneAction}
              anchor="side-toolbar"
            />
            <KeyboardShortcutsPanel open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

            <AnimatePresence>
              {editor.selectionWarning && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 8 }}
                  transition={{ duration: 0.2 }}
                  className="absolute inset-0 z-[80] flex items-center justify-center pointer-events-none"
                >
                  <div className="pointer-events-auto bg-card border border-border shadow-2xl px-8 py-5 max-w-xs text-center">
                    <div className="font-display text-sm uppercase tracking-[0.15em] text-foreground mb-1.5">No Selection</div>
                    <p className="font-mono text-[11px] text-muted-foreground leading-relaxed">{editor.selectionWarning}</p>
                    <button
                      onClick={() => editor.setSelectionWarning(null)}
                      className="mt-4 px-5 py-2 text-[10px] font-bold uppercase tracking-[0.15em] bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
                    >
                      OK
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <GenerationProgress
              visible={workflow.isGenerating || workflow.isModelLoading}
              currentStep={workflow.progressStep}
              queued={workflow.isQueued}
              sending={workflow.isSending}
              onRetry={() => workflow.simulateGeneration()}
              failureMessage={workflow.failureMessage}
              notificationEmail={notificationEmail.notificationEmail}
              storedNotificationEmail={notificationEmail.storedNotificationEmail}
              emailEnabled={notificationEmail.emailEnabled}
              onToggleEmailEnabled={notificationEmail.setEmailEnabled}
              notificationEmailLoading={notificationEmail.isLoading}
              notificationEmailSaving={notificationEmail.isSaving}
              notificationEmailError={notificationEmail.error}
              onSaveNotificationEmail={notificationEmail.saveNotificationEmail}
              onKeepCreating={() => {
                workflow.handleKeepCreating();
                setPrompt("");
                clearReferenceImages();
                setWorkspaceActive(false);
              }}
            />
            <ViewportSideTools
              visible={workflow.hasModel && !workflow.isGenerating && !workflow.isModelLoading}
              compact={layoutMode === "phone"}
              onZoomIn={() => canvasRef.current?.zoomIn()}
              onZoomOut={() => canvasRef.current?.zoomOut()}
              onResetView={() => {
                // Reset View re-frames the camera, so leaving auto-rotate
                // running would immediately drift away from the framing the
                // user just asked for.
                autoRotate.stopAutoRotate();
                canvasRef.current?.resetCamera();
              }}
              onAutoRotate={autoRotate.toggleAutoRotate}
              autoRotateActive={autoRotate.isAutoRotating}
              onExplode={showCadUpload ? () => setExploded(e => !e) : undefined}
              explodeActive={exploded}
              onUndo={editor.handleUndo}
              onRedo={editor.handleRedo}
              undoCount={editor.undoStack.length}
              redoCount={editor.redoStack.length}
              // Phones get none: iPhone Safari cannot fullscreen an element,
              // and fullscreening the view alone would hide the sheet and dock.
              onFullscreen={layoutMode === "phone" ? undefined : () => {
                const el = document.querySelector('[data-cad-viewport]') as HTMLElement;
                if (el) {
                  if (document.fullscreenElement) document.exitFullscreen();
                  else el.requestFullscreen();
                }
              }}
              onDisplayMenu={() => setDisplayMenuOpen(p => !p)}
              onKeyboardShortcuts={layoutMode === "phone" ? undefined : () => setShortcutsOpen(true)}
            />
          </>
      }
    />
    </>
  );
}
