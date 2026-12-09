/**
 * What the user asked for, read from the CAD version that exists. A value that
 * was not stored stays empty (shown as "Not given"): nothing is inferred, and
 * no size is parsed out of the description.
 */
import type { CadRingVersion } from '@/lib/cad-versions-api';
import { METAL_ALLOYS } from '@/lib/metal-weight/alloys';
import { metalWeightLine } from '@/lib/metal-weight/format';
import { pickWeightSource, readWeightTarget } from '@/lib/metal-weight/source';

export interface RequestFacts {
  words: string;
  pieceType: string;
  size: string;
  metal: string;
  weightAsked: string;
  /** The delivered version's estimated weight, only in the metal that was asked for. */
  weightMade: string;
}

export function buildRequestFacts({ jewelryType, prompt, version }: {
  jewelryType: string | null | undefined;
  prompt: string | null | undefined;
  version: CadRingVersion;
}): RequestFacts {
  const target = readWeightTarget(version.weight_target);
  const alloy = target?.alloyId ? METAL_ALLOYS.find((a) => a.id === target.alloyId) : undefined;
  const made = alloy
    ? metalWeightLine(pickWeightSource({ versionVolumeMm3: version.metal_volume_mm3 }), alloy)
    : null;
  return {
    words: prompt?.trim() ?? '',
    pieceType: jewelryType && jewelryType !== 'other' ? jewelryType[0].toUpperCase() + jewelryType.slice(1) : '',
    size: '',
    metal: alloy?.name ?? '',
    weightAsked: target ? `${target.grams} g${target.tolerancePct ? ` (+/- ${target.tolerancePct}%)` : ''}` : '',
    weightMade: made ?? '',
  };
}
