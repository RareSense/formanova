/**
 * The live 3D piece. Reuses the protected CADCanvas unchanged; a still of the
 * view is read from its own canvas (it keeps its drawing buffer).
 */
import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import CADCanvas, { type GemMode } from '@/components/text-to-cad/CADCanvas';
import CADRuntimeErrorBoundary from '@/components/cad/CADRuntimeErrorBoundary';
import { getRefractionSupport, recordRefractionCrash } from '@/lib/gpu-detect';
import type { FixView } from '@/lib/fix-my-cad/fix-tools';
import type { Size } from '@/lib/fix-my-cad/marks';

export interface FixStageHandle {
  snapshot: () => { src: string; size: Size } | null;
  /** Turns the camera around what it is looking at; false if the viewer is not ready. */
  showView: (view: FixView) => boolean;
}

/** The viewer leaves its orbit controls on its canvas. */
interface Orbit {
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

export const FixStage = forwardRef<FixStageHandle, { glbUrl: string; onReady: () => void }>(
  function FixStage({ glbUrl, onReady }, ref) {
    const box = useRef<HTMLDivElement>(null);
    const [gemMode, setGemMode] = useState<GemMode>(() => (getRefractionSupport().safe ? 'refraction' : 'simple'));
    const forced = useRef((mode: GemMode) => { recordRefractionCrash(); setGemMode(mode); }).current;

    useImperativeHandle(ref, () => ({
      showView: (view) => {
        const controls = (box.current?.querySelector('canvas') as { __orbitControls?: Orbit } | null)?.__orbitControls;
        if (!controls) return false;
        const { object, target } = controls;
        const distance = object.position.distanceTo(target);
        const [x, y, z] = DIRECTIONS[view];
        object.position.set(target.x + x * distance, target.y + y * distance, target.z + z * distance);
        controls.update();
        return true;
      },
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
