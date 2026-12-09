/**
 * The live 3D piece. Reuses the protected CADCanvas unchanged; a still of the
 * view is read from its own canvas (it keeps its drawing buffer).
 */
import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import CADCanvas, { type GemMode } from '@/components/text-to-cad/CADCanvas';
import CADRuntimeErrorBoundary from '@/components/cad/CADRuntimeErrorBoundary';
import { getRefractionSupport, recordRefractionCrash } from '@/lib/gpu-detect';
import type { Size } from '@/lib/fix-my-cad/marks';

export interface FixStageHandle {
  snapshot: () => { src: string; size: Size } | null;
}

// Constant identities: CADCanvas reprocesses the model when these change.
const NONE = new Set<string>();
const ignore = () => {};

export const FixStage = forwardRef<FixStageHandle, { glbUrl: string; onReady: () => void }>(
  function FixStage({ glbUrl, onReady }, ref) {
    const box = useRef<HTMLDivElement>(null);
    const [gemMode, setGemMode] = useState<GemMode>(() => (getRefractionSupport().safe ? 'refraction' : 'simple'));
    const forced = useRef((mode: GemMode) => { recordRefractionCrash(); setGemMode(mode); }).current;

    useImperativeHandle(ref, () => ({
      snapshot: () => {
        const canvas = box.current?.querySelector('canvas');
        if (!canvas) return null;
        try {
          return { src: canvas.toDataURL('image/jpeg', 0.9), size: { w: canvas.width, h: canvas.height } };
        } catch {
          return null;
        }
      },
    }), []);

    return (
      <div ref={box} className="absolute inset-0">
        <CADRuntimeErrorBoundary resetKeys={[glbUrl]}>
          <CADCanvas
            hasModel
            glbUrl={glbUrl}
            selectedMeshNames={NONE}
            onMeshClick={ignore}
            transformMode="orbit"
            onModelReady={onReady}
            magicTexturing
            gemMode={gemMode}
            onGemModeForced={forced}
          />
        </CADRuntimeErrorBoundary>
      </div>
    );
  },
);
