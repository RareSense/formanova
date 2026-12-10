/**
 * The live 3D piece. Reuses the protected CADCanvas unchanged; a still of the
 * view is read from its own canvas (it keeps its drawing buffer).
 *
 * It also says when the piece is turning and when it has stopped: STILL_MS after
 * the last turn, zoom, resize or finger, it takes the still by itself (no button
 * for the user) and hands it up; any new movement hands up null first.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import CADCanvas, { type CADCanvasHandle, type CanvasSnapshot, type GemMode } from '@/components/text-to-cad/CADCanvas';
import CADRuntimeErrorBoundary from '@/components/cad/CADRuntimeErrorBoundary';
import { getRefractionSupport, recordRefractionCrash } from '@/lib/gpu-detect';
import type { FixView } from '@/lib/fix-my-cad/fix-tools';
import type { Size } from '@/lib/fix-my-cad/marks';

/** How long the view must stay still before the drawing tools wake up. */
export const STILL_MS = 600;

export interface Still { src: string; size: Size }

export interface FixStageHandle {
  snapshot: () => { src: string; size: Size } | null;
  /** Turns the camera around what it is looking at; false if the viewer is not ready. */
  showView: (view: FixView) => boolean;
}

/** The viewer leaves its orbit controls on its canvas. */
interface Orbit {
  addEventListener?: (type: 'change', listener: () => void) => void;
  removeEventListener?: (type: 'change', listener: () => void) => void;
  object: { position: { set: (x: number, y: number, z: number) => void; distanceTo: (v: unknown) => number } };
  target: { x: number; y: number; z: number };
  update: () => void;
}
const DIRECTIONS: Record<FixView, [number, number, number]> = {
  // Straight down would make the orbit flip, hence the hair of z on top.
  front: [0, 0, 1], back: [0, 0, -1], side: [1, 0, 0], top: [0, 1, 0.001],
};

// Constant identities: CADCanvas reprocesses the model when these change.
const NONE = new Set<string>();
const ignore = () => {};

export interface FixStageProps {
  glbUrl: string;
  onReady: () => void;
  /** null while the piece is turning (or loading); the still of the view once it has stopped. */
  onMotion?: (still: Still | null) => void;
  /** The metal look to show (a pending or accepted metal edit); null = the piece as it was made. */
  metalLook?: string | null;
}

const orbitOf = (box: HTMLDivElement | null) =>
  (box?.querySelector('canvas') as { __orbitControls?: Orbit } | null)?.__orbitControls ?? null;

export const FixStage = forwardRef<FixStageHandle, FixStageProps>(
  function FixStage({ glbUrl, onReady, onMotion, metalLook = null }, ref) {
    const box = useRef<HTMLDivElement>(null);
    const viewer = useRef<CADCanvasHandle>(null);
    /** The parts as loaded, kept while another metal is shown. */
    const asMade = useRef<CanvasSnapshot | null>(null);
    const [modelReady, setModelReady] = useState(false);
    const [gemMode, setGemMode] = useState<GemMode>(() => (getRefractionSupport().safe ? 'refraction' : 'simple'));
    const forced = useRef((mode: GemMode) => { recordRefractionCrash(); setGemMode(mode); }).current;

    const take = useCallback((): Still | null => {
      const canvas = box.current?.querySelector('canvas');
      if (!canvas) return null;
      try {
        return { src: canvas.toDataURL('image/jpeg', 0.9), size: { w: canvas.width, h: canvas.height } };
      } catch {
        return null;
      }
    }, []);

    // Motion: a finger or mouse held on the piece, a wheel, the camera moving (damping too) or a resize.
    const tell = useRef(onMotion);
    tell.current = onMotion;
    const loaded = useRef(false);
    const pressed = useRef(false);
    const timer = useRef<ReturnType<typeof setTimeout>>();
    const watched = useRef<Orbit | null>(null);
    const moved = useCallback(() => {
      clearTimeout(timer.current);
      tell.current?.(null);
      if (!loaded.current || pressed.current) return;
      timer.current = setTimeout(() => tell.current?.(take()), STILL_MS);
    }, [take]);
    const watch = useCallback(() => {
      const controls = orbitOf(box.current);
      if (!controls || controls === watched.current) return;
      watched.current?.removeEventListener?.('change', moved);
      controls.addEventListener?.('change', moved);
      watched.current = controls;
    }, [moved]);
    const ready = useCallback(() => {
      loaded.current = true;
      setModelReady(true);
      watch();
      moved();
      onReady();
    }, [watch, moved, onReady]);

    useEffect(() => {
      const release = () => {
        if (!pressed.current) return;
        pressed.current = false;
        moved();
      };
      window.addEventListener('pointerup', release);
      window.addEventListener('pointercancel', release);
      const sized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => moved());
      if (box.current) sized?.observe(box.current);
      return () => {
        window.removeEventListener('pointerup', release);
        window.removeEventListener('pointercancel', release);
        sized?.disconnect();
        clearTimeout(timer.current);
        watched.current?.removeEventListener?.('change', moved);
      };
    }, [moved]);

    useEffect(() => {
      const canvas = viewer.current;
      if (!modelReady || !canvas?.applyMetalToAll) return;
      if (metalLook) {
        asMade.current ??= canvas.getSnapshot();
        canvas.applyMetalToAll(metalLook);
      } else if (asMade.current) {
        canvas.restoreSnapshot(asMade.current);
        asMade.current = null;
      } else {
        return;
      }
      // The held still shows the old colour: take a new one.
      moved();
    }, [metalLook, modelReady, moved]);

    useImperativeHandle(ref, () => ({
      showView: (view) => {
        const controls = orbitOf(box.current);
        if (!controls) return false;
        const { object, target } = controls;
        const distance = object.position.distanceTo(target);
        const [x, y, z] = DIRECTIONS[view];
        object.position.set(target.x + x * distance, target.y + y * distance, target.z + z * distance);
        controls.update();
        moved();
        return true;
      },
      snapshot: take,
    }), [moved, take]);

    return (
      <div
        ref={box}
        data-testid="fix-stage"
        className="absolute inset-0"
        onPointerDownCapture={() => { pressed.current = true; watch(); moved(); }}
        onWheelCapture={moved}
      >
        <CADRuntimeErrorBoundary resetKeys={[glbUrl]}>
          <CADCanvas
            ref={viewer}
            hasModel
            glbUrl={glbUrl}
            selectedMeshNames={NONE}
            onMeshClick={ignore}
            transformMode="orbit"
            onModelReady={ready}
            magicTexturing
            gemMode={gemMode}
            onGemModeForced={forced}
          />
        </CADRuntimeErrorBoundary>
      </div>
    );
  },
);
