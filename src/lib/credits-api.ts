// Credits API client — relative paths only

import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { DESIGN_IMAGE_CREDITS } from '@/lib/design-image-api';

// Client-side fallback costs used by performCreditPreflight when the backend
// /api/credits/estimate call fails or returns a non-positive value.
// The backend estimate is always preferred; these are last-resort guards only.
// Keys must match the workflow_name sent to the backend.
export const TOOL_COSTS: Record<string, number> = {
  // Photoshoot workflows — standard (1K) photo is 8 credits; higher tiers cost more.
  jewelry_photoshoots_generator: 8,       // model-shot 1K
  jewelry_photoshoots_generator_2k: 15,   // model-shot 2K
  jewelry_photoshoots_generator_4k: 25,   // model-shot 4K
  Product_shot_pipeline: 8,               // product-shot 1K
  Product_shot_pipeline_2k: 15,           // product-shot 2K
  Product_shot_pipeline_4k: 25,           // product-shot 4K
  // High Effort ("higher tier") photoshoots — up to 3 jewelry images + more compute.
  // Effort is chosen by workflow_name (see photoshoot-api WORKFLOW_NAMES/workflowFor).
  // Real cost comes from /api/credits/estimate keyed by workflow_name + image_size;
  // these are only last-resort gate fallbacks when the estimate call fails. Because the
  // key is the bare workflow_name (one value per name, no per-tier suffix), each
  // fallback is set to the MAX tier it covers so the gate never under-quotes. Values per
  // the Pricing Restructure handoff (2026-07-06): on-model high 1K/2K/4K = 20/32/44,
  // PDP high 1K/2K/4K = 12/18/24.
  jewelry_photoshoots_generator_higher_tier: 32,     // model-shot high 1K/2K (max = 2K)
  jewelry_photoshoots_generator_higher_tier_4k: 44,  // model-shot high 4K
  Product_shot_pipeline_higher_tier: 18,             // product-shot high 1K/2K (max = 2K)
  Product_shot_pipeline_higher_tier_4k: 24,          // product-shot high 4K
  // Upscale — real cost depends on tier + factor (sent via pricing_context to the
  // estimate endpoint). This flat key is only a last-resort gate fallback when the
  // estimate call fails; set mid-grid so it neither blocks cheap nor approves the
  // most expensive runs blindly.
  upscale_image: 30,
  // Human fix pricing is policy-driven by pricing_context (source_asset_id /
  // workflow_id / effort / shot_type / image_size). This fallback is only
  // used if /credits/estimate fails, so keep it at the highest current hold instead
  // of the removed legacy static 10/13/18 table.
  human_fix_photoshoot: 44,
  // Product Shot from CAD: one picture (white or photo) per run; the backend policy
  // prices it by resolution, 24 / 36 / 48 for 1K / 2K / 4K. The page reads that list
  // (cad-to-catalog-run picturePrice); this key is the gate's last resort, at the
  // max tier so it never under-quotes. Opening a large .3dm is free.
  cad_to_catalog_shot: 48,
  cad_to_catalog_fastload: 0,
  // One design picture (new design, edit, regenerate or angle); the backend
  // policy design_image_v1 charges the same fixed amount.
  design_image_v1: DESIGN_IMAGE_CREDITS,
  cad_generation: 85,
  ring_full_pipeline: 85,
  ring_generate_v1: 85,
  ring_edit_v1: 85,
  // No ring_cad_nurbs_v1 entry on purpose. Backend prices it per llm_tier and
  // changes it, so any number here goes stale silently. Without a fallback the
  // estimate simply reports unavailable and the start call enforces the
  // balance, returning 402 with the shortfall.
  // Model-specific costs for ring_generate_v1
  'ring_generate_v1:gemini': 85,
  'ring_generate_v1:claude-sonnet': 120,
  'ring_generate_v1:claude-opus': 150,
};

export interface CreditBalance {
  balance: number;
  /** Held by runs in progress. */
  reserved?: number;
  reserved_balance?: number;
  available?: number;
}

/** "N available · M reserved" while something is reserved, else null (owner, 2026-12-07). */
export function heldCreditsLabel(available: number | null | undefined, reserved: number | null | undefined): string | null {
  return typeof available === 'number' && typeof reserved === 'number' && reserved > 0
    ? `${available.toLocaleString()} available · ${reserved.toLocaleString()} reserved`
    : null;
}

/**
 * Single source of truth for credit balance.
 * Calls GET /credits/balance/me with JWT auth.
 * Throws AuthExpiredError on 401 (handled by authenticatedFetch).
 */
export async function fetchBalance(): Promise<CreditBalance> {
  const response = await authenticatedFetch('/api/credits/balance/me');

  if (!response.ok) {
    throw new Error('Failed to fetch credits');
  }

  return await response.json();
}

