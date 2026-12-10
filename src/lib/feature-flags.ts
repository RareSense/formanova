/**
 * Frontend rollout gates for CAD tools that are still allowlisted.
 * This is a UI-only gate - not a security boundary.
 */

function getAllowlist(envKey: string): string[] {
  const rawValue = import.meta.env[envKey];
  if (!rawValue || typeof rawValue !== 'string') return [];

  return rawValue
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

function isAllowlistedEmail(email: string | undefined | null, envKey: string): boolean {
  if (!email) return false;
  return getAllowlist(envKey).includes(email.trim().toLowerCase());
}

/**
 * GLB rename UI in the Text-to-CAD history card — controlled by VITE_CAD_RENAME_ENABLED.
 * Set to "true" to show the pencil/rename; anything else (or absent) keeps it hidden.
 */
export const CAD_RENAME_ENABLED = import.meta.env.VITE_CAD_RENAME_ENABLED === 'true';

/**
 * Users allowed to see the weight estimation + STL export tools.
 */
export function isWeightStlEnabled(email: string | undefined | null): boolean {
  return isAllowlistedEmail(email, 'VITE_WEIGHT_STL_ALLOWLIST_EMAILS');
}

/**
 * Alternate two-column upload layout — enabled for all users.
 */
/**
 * Users allowed to see the "Upload CAD File" button on the initial prompt screen.
 */
export function isCadUploadEnabled(email: string | undefined | null): boolean {
  return isAllowlistedEmail(email, 'VITE_CAD_UPLOAD_ALLOWLIST_EMAILS');
}

/**
 * Improve My CAD (the marking screen that takes the Improve button's place).
 * Owner: the FormaNova founder. Reason: sending a fix is not built in the
 * backend yet, so only invited testers may see the screen. Remove when sending
 * works and the screen ships to everyone. Off when the variable is absent.
 */
export function isFixMyCadEnabled(email: string | undefined | null): boolean {
  // Owner 2026-12-11: "make it visible to all" -> the list may be just "*": every signed-in user.
  if (email && getAllowlist('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS').includes('*')) return true;
  return isAllowlistedEmail(email, 'VITE_FIX_MY_CAD_ALLOWLIST_EMAILS');
}

/**
 * Submit in Revise My CAD (price shown, Yes, submit). Owner: the FormaNova founder.
 * Since 2026-12-11 Submit starts the same improve as the old Improve button, with
 * no notes and no backend change. Reason: it spends real credits, so it is on
 * only where the owner turns it on. Remove when Revise My CAD ships to everyone.
 * Off unless VITE_FIX_MY_CAD_SEND is exactly "true".
 */
export function isFixMyCadSendEnabled(): boolean {
  return import.meta.env.VITE_FIX_MY_CAD_SEND === 'true';
}

/**
 * The "Mark it up" option of Revise My CAD (no call: pins and notes on the piece).
 * Owner: the FormaNova founder. Reason: built, but the owner has not decided on the
 * second option yet (2026-12-10), so the popup offers only "Talk to AI". Remove when
 * the owner picks the second option. Off unless VITE_FIX_MY_CAD_NO_CALL is exactly "true".
 */
export function isFixMyCadNoCallEnabled(): boolean {
  return import.meta.env.VITE_FIX_MY_CAD_NO_CALL === 'true';
}

/**
 * Image to 3D shipped publicly — the flag was removed per its own removal
 * condition and the history section renders for everyone.
 * VITE_IMAGE_TO_CAD_ALLOWLIST_EMAILS is no longer read and can be dropped
 * from .env files.
 */

/**
 * "What best describes you?" onboarding screen — enabled for all users.
 */
/**
 * Asset metadata (category label, inline model rename) — enabled for all users.
 */
/**
 * "View Guide" button on the My Products panel in the upload step.
 */
/**
 * "Show all" toggle in the jewelry vault picker — bypasses intended_use filter.
 */
/**
 * Onboarding welcome screen — input quality guidelines + Terms of Service gate.
 */
/**
 * Authenticated image fetching via blob URLs for /artifacts/ paths.
 */
/**
 * "Not satisfied?" feedback widget on the result screen.
 */
/**
 * In-studio onboarding popup (multi-step) + model guide button on the model canvas.
 */
/**
 * Pre-selection screen at /studio — choose Model Shot or Product Shot.
 */
/**
 * Product shot upload guide modal — shown once before the user's first product shot.
 */
/**
 * Bottom-left test menu (upload guide, product shot guide, role picker).
 */

/**
 * Bulk Studio workspace (/studio/bulk/:type) — controlled by VITE_BULK_STUDIO_ENABLED.
 * "true" routes the category screens into the new workspace; anything else keeps
 * the legacy wizard at /studio/:type. Remove once the workspace replaces the wizard.
 */
export const BULK_STUDIO_ENABLED = import.meta.env.VITE_BULK_STUDIO_ENABLED === 'true';

/** Where a category card should send the user. */
export function studioPathFor(type: string): string {
  return BULK_STUDIO_ENABLED ? `/studio/bulk/${type}` : `/studio/${type}`;
}
