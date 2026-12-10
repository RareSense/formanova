import posthog from 'posthog-js';
import type { UserType } from '@/lib/onboarding-api';
import type { CadSource, CadRestoreEntry } from '@/lib/cad-analytics';
import type { ClaimRuleId } from '@/lib/fix-my-cad/claim-guard';
import type { CallErrorCode } from '@/lib/ruby-call/webrtc-call';

export type CadOperation = 'generate' | 'improve';

/** Safe wrapper — only fires when PostHog is loaded */
function capture(event: string, properties?: Record<string, unknown>) {
  // posthog.__loaded is always true after eager init in main.tsx.
  // Guard kept as a safety net in case init order ever changes.
  if (posthog.__loaded) {
    posthog.capture(event, properties);
  }
}

// ═══════ localStorage helper ════════════════════════════════════════

const PH_FIRST_GEN_KEY = 'ph_first_generation_done';

/** Returns true only on the very first generation_completed call ever.
 *  Flips to false permanently after that.
 *  Stored in localStorage — robust to session resets, not to storage clears. */
export function consumeFirstGeneration(): boolean {
  const done = localStorage.getItem(PH_FIRST_GEN_KEY) === '1';
  if (!done) localStorage.setItem(PH_FIRST_GEN_KEY, '1');
  return !done;
}

// ═══════ Types ══════════════════════════════════════════════════════

export type UserProfession = 'jewelry_brand' | 'freelancer' | 'researcher_student' | 'content_creator' | 'other';

export interface CategorySelectedProps {
  category: string;
  is_first_selection: boolean;
  mode?: 'product-shot' | 'model-shot';
}

export interface JewelryUploadedProps {
  category: string;
  upload_type: string;
  was_flagged: boolean;
}

export interface ValidationFlaggedProps {
  category: string;
  detected_label: string;
}

export interface ModelSelectedProps {
  category: string;
  model_type: 'catalog' | 'custom_upload';
}

export interface PaywallHitProps {
  category: string;
  steps_completed: number;
  /** Set only by the CAD tools, so CAD paywall hits are separable from
   *  photoshoot ones. Photoshoot callers omit it and their payload is
   *  byte-identical to before. */
  source?: CadSource;
}

export interface CadGenerationCompletedProps {
  category: string;
  /** Absent for a run persisted before the analytics bundle existed. */
  prompt_length?: number;
  duration_ms: number;
  /** The Temporal workflow id this run was given at submission. Present on
   *  every generation event so a run's start, completion and failure can be
   *  joined exactly, rather than inferred from person identity and timing.
   *  Absent only on a `start` stage failure, where the run never got one. */
  workflow_id?: string;
  /** Which CAD tool produced this. Optional so the pre-existing payload shape
   *  stays valid; every live caller now passes it. */
  source?: CadSource;
  reference_image_count?: number;
  llm_tier?: string;
  is_first_ever?: boolean;
  operation?: CadOperation;
  from_version?: number;
}

export interface GenerationCompleteProps {
  source: string;
  category: string;
  upload_type: string | null;
  duration_ms: number;
  is_first_ever: boolean;
  aspect_ratio?: string;
  resolution?: string;
  /** Effort tier of this generation: 'low' or 'high'. Only set for real photoshoot
   *  generations (not upscales), so low-vs-high counts exclude upscales. */
  effort?: 'low' | 'high';
  /** How many jewelry images were actually used for this generation (1-3). 1 for
   *  low effort; up to 3 for high effort. Captured at generate time, so uploading
   *  N images without generating never counts. */
  jewelry_image_count?: number;
}

export interface PaymentSuccessProps {
  package: string;
  amount_usd: number;
  currency_shown: string;
}

export interface UserTypeSelectedProps {
  user_type: UserType;
}

export interface FeedbackSubmittedProps {
  category: string;
  generation_type: string;
  complaint_length: number;
  workflow_id: string | null;
}

export interface FeedbackModalOpenedProps {
  category: string;
  workflow_id: string | null;
}

export interface AIFixModalOpenedProps {
  category: string;
  workflow_id: string | null;
}

// ═══════ Feedback ═══════════════════════════════════════════════════

export function trackAIFixModalOpened(props: AIFixModalOpenedProps) {
  capture('ai_fix_modal_opened', { ...props });
}

export function trackFeedbackModalOpened(props: FeedbackModalOpenedProps) {
  capture('feedback_modal_opened', { ...props });
}

export function trackFeedbackSubmitted(props: FeedbackSubmittedProps) {
  capture('feedback_submitted', { ...props });
}

// ═══════ Onboarding / Upload Guide ══════════════════════════════════

export function trackUploadGuideViewed() {
  capture('upload_guide_viewed');
}

export function trackUploadGuideAcknowledged() {
  capture('upload_guide_acknowledged');
}

export function trackProductShotGuideViewed() {
  capture('product_shot_guide_viewed');
}

export function trackProductShotGuideAcknowledged() {
  capture('product_shot_guide_acknowledged');
}

export function trackUserTypeSelected(props: UserTypeSelectedProps) {
  capture('user_type_selected', { ...props });
  if (posthog.__loaded) posthog.setPersonProperties({ user_type: props.user_type });
}

// ═══════ Brand form funnel ══════════════════════════════════════════

export interface BrandFormOpenedProps {
  /** Where the popup appeared: role picker vs the existing-user Studio prompt. */
  source: 'onboarding' | 'studio_prompt';
}

export function trackBrandFormOpened(props: BrandFormOpenedProps) {
  capture('brand_form_opened', { ...props });
}

/** Field SHAPE only — never the entered values, which are confidential. */
export interface BrandFormSubmittedProps {
  source: 'onboarding' | 'studio_prompt';
  has_website: boolean;
  has_store: boolean;
  has_location: boolean;
  has_markets: boolean;
  social_count: number;
  has_brand_book: boolean;
}

export function trackBrandFormSubmitted(props: BrandFormSubmittedProps) {
  capture('brand_form_submitted', { ...props });
}

/** The user cleared their entire brand profile from Brand Settings. */
export function trackBrandDetailsDeleted() {
  capture('brand_details_deleted');
}

// ═══════ Auth Events ════════════════════════════════════════════════

export function trackSignup(method: string, email?: string) {
  capture('user_signed_up', { method, email });
}

export function trackLogin(method: string, email?: string) {
  capture('user_logged_in', { method, email });
}

export function trackLogout() {
  capture('user_logged_out');
  if (posthog.__loaded) posthog.reset();
}

// ═══════ Feature Usage ══════════════════════════════════════════════

export function trackStudioOpen(category: string) {
  capture('studio_opened', { category });
}

export function trackStudioTypeSelected(mode: 'product-shot' | 'model-shot') {
  capture('studio_type_selected', { mode });
}

export function trackStudioModeSwitched(mode: 'product-shot' | 'model-shot') {
  capture('studio_mode_switched', { mode });
}

export function trackBatchSubmit(imageCount: number, category: string) {
  capture('batch_submitted', { image_count: imageCount, category });
}

export function trackGenerationStart(source: string) {
  capture('generation_started', { source });
}

// Signature change: was trackGenerationComplete(source: string, durationMs?: number)
// Only one call site — UnifiedStudio.tsx. Update it when updating this function.
export function trackGenerationComplete(props: GenerationCompleteProps) {
  capture('generation_completed', { ...props });
}

// ═══════ New Funnel Events ═══════════════════════════════════════════

export function trackMyProductsCategoryFiltered(props: { category: string }) {
  capture('my_products_category_filtered', { ...props });
}

export function trackCategorySelected(props: CategorySelectedProps) {
  capture('category_selected', { ...props });
}

export function trackJewelryUploaded(props: JewelryUploadedProps) {
  capture('jewelry_uploaded', { ...props });
}

export function trackValidationFlagged(props: ValidationFlaggedProps) {
  capture('validation_flagged', {
    ...props,
    validation_reason: 'wrong_shot_type', // static — only reason currently
  });
}

export function trackModelSelected(props: ModelSelectedProps) {
  capture('model_selected', { ...props });
}

export function trackInspirationSelected(props: { category: string; inspiration_id: string; inspiration_label: string; inspiration_category: string | null }) {
  capture('inspiration_selected', { ...props });
}

export function trackPaywallHit(props: PaywallHitProps) {
  capture('paywall_hit', { ...props });
}

export function trackCadGenerationCompleted(props: CadGenerationCompletedProps) {
  capture('cad_generation_completed', { ...props });
}

// ═══════ CAD funnel ════════════════════════════════════════════
//
// Text-to-CAD and Image-to-CAD are one event set with a `source` property, not
// two parallel sets of event names. They share a single hook
// (useImageToCADWorkflow) and differ only by input, so they are the same user
// action along one dimension. The property assembly lives in
// `@/lib/cad-analytics`; this file only owns the names and payload shapes.

export interface CadStudioOpenProps {
  source: CadSource;
}

export interface CadReferenceUploadedProps {
  source: CadSource;
  /** How many images this one action added. */
  image_count: number;
  /** Running total afterwards, so drop-off can be read against set size. */
  total_after_add: number;
}

export interface CadGenerationStartedProps {
  source: CadSource;
  /** The Temporal workflow id this run was given at submission. Present on
   *  every generation event so a run's start, completion and failure can be
   *  joined exactly, rather than inferred from person identity and timing.
   *  Absent only on a `start` stage failure, where the run never got one. */
  workflow_id?: string;
  category: 'ring';
  prompt_length: number;
  reference_image_count: number;
  llm_tier: string;
  is_first_ever: boolean;
  operation: CadOperation;
  from_version?: number;
}

export interface CadImproveRequestedProps {
  workflow_id: string;
  source: CadSource;
  from_version: number;
}

export type CadImproveOutcome =
  | 'improved'
  | 'nothing_to_fix'
  | 'no_safe_fix'
  | 'requirement_conflict'
  | 'not_improvable'
  | 'failed';

export interface CadImproveFinishedProps {
  workflow_id: string;
  source: CadSource;
  from_version: number;
  to_version?: number;
  new_version_created: boolean;
  outcome: CadImproveOutcome;
  version_label_code?: string;
  stop_reason?: string;
  likeness_status?: string;
  changed: boolean;
  improved_issue_count: number;
  new_issue_count: number;
  open_issue_count: number;
  duration_ms: number;
  projected_cost?: number;
  authorized_budget?: number;
}

export interface CadGenerationFailedProps {
  source: CadSource;
  /** The Temporal workflow id this run was given at submission. Present on
   *  every generation event so a run's start, completion and failure can be
   *  joined exactly, rather than inferred from person identity and timing.
   *  Absent only on a `start` stage failure, where the run never got one. */
  workflow_id?: string;
  /** `start` means the run never got a workflow_id; `run` means the backend
   *  accepted it and then failed. They have completely different causes, so
   *  collapsing them would make the failure rate unactionable. */
  failure_stage: 'start' | 'run';
  duration_ms: number;
  /** Whether backend gave us copy to show. False means the user saw the
   *  generic message, which is a support burden worth counting.
   *
   *  Only ever set for `failure_stage: 'start'`. A run-stage failure is
   *  surfaced through GenerationsContext, whose TrackedGeneration carries no
   *  failure text, so there is nothing to report. Omitted rather than sent as
   *  a constant false, which would read as "backend never explains run
   *  failures" when the truth is that this layer cannot see it. */
  has_failure_message?: boolean;
}

export interface CadResultRestoredProps {
  source: CadSource;
  entry: CadRestoreEntry;
  restore_ok: boolean;
}

export function trackCadStudioOpen(props: CadStudioOpenProps) {
  capture('cad_studio_open', { ...props });
}

export function trackCadReferenceUploaded(props: CadReferenceUploadedProps) {
  capture('cad_reference_uploaded', { ...props });
}

export function trackCadGenerationStarted(props: CadGenerationStartedProps) {
  capture('cad_generation_started', { ...props });
}

export function trackCadGenerationFailed(props: CadGenerationFailedProps) {
  capture('cad_generation_failed', { ...props });
}

export function trackCadImproveRequested(props: CadImproveRequestedProps) {
  capture('cad_improve_requested', { ...props });
}

export function trackCadImproveFinished(props: CadImproveFinishedProps) {
  capture('cad_improve_finished', { ...props });
  if (!posthog.__loaded) return;
  // posthog-js has no people.increment (people is set/set_once only); calling
  // it threw inside the failure handler and left a failed Improve stuck on
  // "generating". Counts come from the cad_improve_finished events. Analytics
  // must never break the flow that calls it, hence the guard.
  try {
    posthog.people.set({
      last_improve_at: new Date().toISOString(),
      last_improve_outcome: props.outcome,
    });
  } catch {
    // ignore: the event above is already captured
  }
}

/** Fired when a finished run is reopened from a deep link. `entry` says where
 *  the link came from; see CAD_RESTORE_SRC_PARAM in cad-analytics for why
 *  `external` is the email proxy. */
export function trackCadResultRestored(props: CadResultRestoredProps) {
  capture('cad_result_restored', { ...props });
}

// ═══════ Conversion / Checkout ══════════════════════════════════════

export function trackCheckoutStart(plan?: string) {
  capture('checkout_started', { plan });
}

// Signature change: was trackPaymentSuccess(plan?: string)
// Only one call site — PaymentSuccess.tsx:63. Update it when updating this function.
export function trackPaymentSuccess(props: PaymentSuccessProps) {
  capture('payment_success', { ...props });
}

export function trackPaymentCancel() {
  capture('payment_cancelled');
}

export function trackStarterPackPurchased() {
  capture('starter_pack_purchased');
}

// ═══════ Engagement ═════════════════════════════════════════════════

export function trackButtonClick(buttonName: string, context?: string) {
  capture('button_clicked', { button: buttonName, context });
}

export function trackFormSubmit(formName: string) {
  capture('form_submitted', { form: formName });
}

// ═══════ 3D Rendering Diagnostics ═══════════════════════════════════

export function trackWebGLContextLost(stats: Record<string, unknown>) {
  capture('webgl_context_lost', stats);
}

export function trackWebGLContextRestored(stats: Record<string, unknown>) {
  capture('webgl_context_restored', stats);
}

// ═══════ User Identification ═════════════════════════════════════════

export function identifyUser(userId: string, properties?: Record<string, unknown>) {
  if (posthog.__loaded) {
    posthog.identify(userId, properties);
  }
}

export function setUserProfession(profession: UserProfession) {
  if (posthog.__loaded) {
    posthog.setPersonProperties({ profession });
  }
}

// ═══════ Studio Actions ══════════════════════════════════════════════

// No breaking change — new optional `category` property added
export function trackDownloadClicked(props?: {
  file_name?: string;
  file_type?: string;
  context?: string;
  category?: string;
  /** Which CAD tool produced the downloaded model. The generations history
   *  serves both tools from one card, so without this every download made
   *  outside the studio pages is unattributable. */
  source?: CadSource;
}) {
  capture('download_clicked', props ?? {});
}

// Catalog from CAD: a shoot started (one or many CAD files into catalog pictures).
// Fired once the credit and device checks pass, so every started gets exactly one
// catalog_shoot_completed. A retry of a piece is a new shoot.
export interface CatalogShootStartedProps {
  /** Joins this shoot's started and completed events, as workflow_id does for CAD runs. */
  shoot_id: string;
  pieces: number;
  pictures: number;
  /** Photo backgrounds ticked; each such picture is an AI placement. */
  photo_backgrounds: number;
  /** Metals ticked; 0 = each piece keeps its own. */
  metals: number;
}

export function trackCatalogShootStarted(props: CatalogShootStartedProps) {
  capture('catalog_shoot_started', { ...props });
}

// Catalog from CAD funnel, mirroring the CAD funnel above one event for one:
//   catalog_opened          ~ cad_studio_open
//   catalog_file_uploaded   ~ cad_reference_uploaded
//   catalog_model_loaded / _load_failed   the server fastload of a heavy .3dm
//   catalog_shot_completed / _failed      ~ cad_generation_completed / _failed, per picture
//   catalog_shoot_completed               the whole shoot settled
// There is one tool here, so no `source`. Like the CAD failed event, failures
// carry a stage and never the error text.

/** The cad_to_catalog_shot run kind: "photo" is placed by AI, "white" is a drawn
 *  picture (white or transparent) kept as it is. */
export type CatalogShotKind = 'photo' | 'white';

export function trackCatalogOpened() {
  capture('catalog_opened');
}

export interface CatalogFileUploadedProps {
  /** New pieces (CAD files) this one action added. */
  piece_count: number;
  /** Pieces in the list afterwards. */
  total_after_add: number;
}

export function trackCatalogFileUploaded(props: CatalogFileUploadedProps) {
  capture('catalog_file_uploaded', { ...props });
}

/** The cad_to_catalog_fastload run for a heavy .3dm. Its result carries no
 *  timings or triangle counts, so only what the browser measured is sent. */
export interface CatalogModelLoadedProps {
  duration_ms: number;
  file_bytes: number;
}

export function trackCatalogModelLoaded(props: CatalogModelLoadedProps) {
  capture('catalog_model_loaded', { ...props });
}

export type CatalogModelLoadFailedProps = CatalogModelLoadedProps;

export function trackCatalogModelLoadFailed(props: CatalogModelLoadFailedProps) {
  capture('catalog_model_load_failed', { ...props });
}

export interface CatalogShotCompletedProps {
  kind: CatalogShotKind;
  /** Singular jewelry type of the piece ('ring', 'other', ...). */
  category: string;
  resolution: string;
  /** From sending the paid run to its result. */
  duration_ms: number;
}

export function trackCatalogShotCompleted(props: CatalogShotCompletedProps) {
  capture('catalog_shot_completed', { ...props });
}

export interface CatalogShotFailedProps extends CatalogShotCompletedProps {
  /** `draw`: the picture failed in the browser (render or background photo),
   *  so no paid run was sent. `run`: the paid run was sent and failed. */
  failure_stage: 'draw' | 'run';
}

export function trackCatalogShotFailed(props: CatalogShotFailedProps) {
  capture('catalog_shot_failed', { ...props });
}

export interface CatalogShootCompletedProps {
  shoot_id: string;
  /** catalog_shot_completed events in this shoot. */
  succeeded: number;
  /** catalog_shot_failed events in this shoot. */
  failed: number;
  /** Stopped by the user or by running out of credits. */
  stopped: boolean;
  /** The page closed with the shoot still going: its unfinished runs were
   *  cancelled, so the counts are what had settled by then. */
  abandoned: boolean;
  duration_ms: number;
}

export function trackCatalogShootCompleted(props: CatalogShootCompletedProps) {
  capture('catalog_shoot_completed', { ...props });
}

// Fired only on a confirmed successful export (draft product created in the
// user's store) — not on button click — so unique-user counts answer
// "how many people actually put an image into Shopify".
export function trackShopifyExported(props?: {
  context?: string;
}) {
  capture('shopify_exported', props ?? {});
}

export interface AIFixSubmittedProps {
  category: string;
  prompt_length: number;
  workflow_id: string | null;
  regeneration_number: number;
}

export function trackAIFixSubmitted(props: AIFixSubmittedProps) {
  capture('ai_fix_submitted', { ...props });
}

// ═══════ Upscale Events ══════════════════════════════════════════════

export interface UpscaleStartedProps {
  /** Source image tier that drives billing: '1K' | '2K' | '4K'. */
  source_tier: string;
  /** Integer multiplier the user chose (2-9). */
  factor: number;
  /** Quoted hold price at launch (from estimateUpscaleCostCached), not a settled charge. */
  credits_cost: number;
  /** Singular jewelry category. */
  category: string;
  is_product_shot: boolean;
  /** Where the upscale was launched from. */
  surface: 'studio' | 'history';
}

export function trackUpscaleStarted(props: UpscaleStartedProps) {
  capture('upscale_started', { ...props });
}

export interface UpscaleCompletedProps {
  source_tier: string;
  factor: number;
  credits_cost: number;
  category: string;
  is_product_shot: boolean;
  surface: 'studio' | 'history';
}

export function trackUpscaleCompleted(props: UpscaleCompletedProps) {
  capture('upscale_completed', { ...props });
}

export interface UpscalePaywallHitProps {
  source_tier: string;
  factor: number;
  credits_cost: number;
  category: string;
  surface: 'studio' | 'history';
}

export function trackUpscalePaywallHit(props: UpscalePaywallHitProps) {
  capture('upscale_paywall_hit', { ...props });
}

// ═══════ Ruby (Done For You) Funnel ══════════════════════════════════
// card click → call started → connected → price shown → payment link → paid → uploads → ended.
// Numbers and labels only: never an email, name, link, transcript or call id.

/** The Done For You offer pop-up for paying users (owner, 2026-11-08): shown, talk_clicked, declined, closed. */
export function trackDfyOffer(step: 'shown' | 'talk_clicked' | 'declined' | 'closed', moment: 'dashboard' | 'after_image') {
  capture(`dfy_offer_${step}`, { moment });
}

/** Dashboard Large Projects card clicked (owner, 2026-11-20): measures demand. Compare with ruby_call_started to see who opens the call window and leaves. */
export function trackLargeProjectsClicked() {
  capture('large_projects_clicked', { source: 'dashboard' });
}

// ═══════ Free tools: jewelry line sheet (owner, 2026-11-21) ══════════

export interface LineSheetDownloadedProps {
  products: number;
  pages: number;
  has_terms: boolean;
  has_logo: boolean;
  paper: 'letter' | 'a4';
  currency: string;
  layout: 'grid' | 'detailed';
}

/** First piece added to a line sheet: the visitor really started using the tool. */
export function trackLineSheetStarted(props: { method: 'photos' | 'typed' | 'paste' }) {
  capture('line_sheet_started', { ...props });
}

/** PDF downloaded. Counts only: photos and product text never go to analytics. */
export function trackLineSheetDownloaded(props: LineSheetDownloadedProps) {
  capture('line_sheet_downloaded', { ...props });
}

export interface LineSheetFailedProps {
  reason: 'photo_skipped' | 'pdf_error';
  /** How many photos were skipped (1 for a PDF error). */
  count: number;
  /** Why each photo was skipped; never file names or contents. */
  kinds?: ('unsupported' | 'too_large' | 'unreadable')[];
}

/** Something in the tool failed for the visitor: photos it could not open, or the PDF build. */
export function trackLineSheetFailed(props: LineSheetFailedProps) {
  capture('line_sheet_failed', { ...props });
}

// ═══════ Free tools: jewelry CAD tech sheet (owner, 2026-11-21) ═════

/** A CAD file was opened in the tech sheet tool. no_mesh: Rhino parts saved without display meshes. */
export function trackCadSheetStarted(props: { format: string; no_mesh: boolean }) {
  capture('cad_sheet_started', { ...props });
}

/** Tech sheet PDF downloaded. Counts only; never the file or what was typed. */
export function trackCadSheetDownloaded(props: { format: string; has_views: boolean; units_confirmed: boolean; fields_filled: number; measured: number; typed_over: number }) {
  capture('cad_sheet_downloaded', { ...props });
}

export function trackCadSheetCtaClicked(props: { cta: 'cad_photos' | 'sketch_to_cad' }) {
  capture('cad_sheet_cta_clicked', { ...props });
}

export function trackCadSheetFailed(props: { reason: 'unsupported' | 'too_large' | 'unreadable' | 'pdf_error' }) {
  capture('cad_sheet_failed', { ...props });
}

// ═══════ Free tools: jewelry photo checker (owner, 2026-11-21) ══════

type PhotoMarketplace = 'amazon' | 'etsy' | 'shopify';

export interface PhotoCheckResultProps {
  marketplace: PhotoMarketplace;
  verdict: 'good' | 'attention' | 'unknown';
  /** Ids of checks that did not pass: size, shape, background, fill, file. */
  issues: string[];
  background: 'white' | 'near-white' | 'plain' | 'busy';
  long_side: number;
}

/** A photo was added to the checker. */
export function trackPhotoCheckStarted(props: { marketplace: PhotoMarketplace }) {
  capture('photo_check_started', { ...props });
}

/** The checklist was shown. Codes and sizes only, never the photo. */
export function trackPhotoCheckResult(props: PhotoCheckResultProps) {
  capture('photo_check_result', { ...props });
}

export function trackPhotoCheckFixed(props: { marketplace: PhotoMarketplace }) {
  capture('photo_check_fixed', { ...props });
}

export function trackPhotoCheckDownloaded(props: { marketplace: PhotoMarketplace; fixed: boolean; format: 'jpg' | 'webp'; resized: boolean }) {
  capture('photo_check_downloaded', { ...props });
}

/** The FormaNova offer under the checker was clicked. */
export function trackPhotoCheckCtaClicked(props: { cta: 'on_model' | 'studio_photos'; verdict: 'good' | 'attention' | 'unknown' }) {
  capture('photo_check_cta_clicked', { ...props });
}

export function trackPhotoCheckFailed(props: { reason: 'unsupported' | 'too_large' | 'unreadable' | 'fix_error' }) {
  capture('photo_check_failed', { ...props });
}

/** The FormaNova offer under the tool was clicked. */
export function trackLineSheetCtaClicked(props: { cta: 'collection_photos' }) {
  capture('line_sheet_cta_clicked', { ...props });
}

export function trackRubyCtaClicked(props: { signed_in: boolean }) {
  capture('ruby_cta_clicked', { ...props });
}

export function trackRubyCallStarted(props: { language: string }) {
  capture('ruby_call_started', { ...props });
}

export function trackRubyCallConnected(props: { language: string; connect_ms: number }) {
  capture('ruby_call_connected', { ...props });
}

export interface RubyCallFailedProps {
  error_code: string;
  /** Whether the call had connected before it failed. */
  stage: 'connecting' | 'live';
}

export function trackRubyCallFailed(props: RubyCallFailedProps) {
  capture('ruby_call_failed', { ...props });
}

export interface RubyQuoteShownProps {
  approved: boolean;
  total_cents: number | null;
  /** All items on the quote added up (images, models, add-ons). */
  image_count: number;
  /** Sizes on the quote, e.g. "1k,4k". Empty when none. */
  sizes: string;
  turnaround: string;
  installments: number;
  last_offer: boolean;
  /** 1 for the first price on the call, 2 for the next, and so on. */
  quote_number: number;
}

export function trackRubyQuoteShown(props: RubyQuoteShownProps) {
  capture('ruby_quote_shown', { ...props });
}

export interface RubyPaymentLinkCreatedProps {
  total_cents: number;
  first_payment_cents: number;
  installments: number;
  /** A test link (no real payment possible). */
  simulated: boolean;
}

export function trackRubyPaymentLinkCreated(props: RubyPaymentLinkCreatedProps) {
  capture('ruby_payment_link_created', { ...props });
}

export function trackRubyPaymentReceived(props: { amount_cents: number; seconds_into_call: number }) {
  capture('ruby_payment_received', { ...props });
}

export function trackRubyFilesUploaded(props: { purpose: string; uploaded: number; failed: number }) {
  capture('ruby_files_uploaded', { ...props });
}

export function trackRubyTeamContactShown() {
  capture('ruby_team_contact_shown');
}

export interface RubyCallEndedProps {
  duration_s: number;
  reason: string;
  quotes_shown: number;
  link_created: boolean;
  paid: boolean;
  files_uploaded: number;
  error_code: string | null;
  /** How long the caller waited for Ruby's answers (caller's last words to her first words). */
  turn_waits?: number;
  turn_wait_p50_ms?: number | null;
  turn_wait_max_ms?: number | null;
  turn_waits_over_6s?: number;
  lookup_wait_max_ms?: number | null;
}

export function trackRubyCallEnded(props: RubyCallEndedProps) {
  capture('ruby_call_ended', { ...props });
}

// ═══════ Improve My CAD (separate from Ruby sales events) ═══════════════
// Counts only: never the words, pictures or marks a customer made.

export function trackFixCadOpened(props: { category: string }) {
  capture('fix_cad_opened', { ...props });
}

export function trackFixCadChangeAdded(props: { source: 'view' | 'photo' | 'words'; marks: number }) {
  capture('fix_cad_change_added', { ...props });
}

export function trackFixCadChangeDeclined() {
  capture('fix_cad_change_declined');
}

export function trackFixCadPictureAdded(props: { count: number }) {
  capture('fix_cad_picture_added', { ...props });
}

export function trackFixCadSendClicked(props: { changes: number; pictures: number }) {
  capture('fix_cad_send_clicked', { ...props });
}

export function trackFixCadClosed(props: { changes: number; seconds: number }) {
  capture('fix_cad_closed', { ...props });
}

// The Improve My CAD call. Never reuse the ruby_ events: those measure sales.
export function trackFixCadCallStarted() {
  capture('fix_cad_call_started');
}

export function trackFixCadCallConnected() {
  capture('fix_cad_call_connected');
}

export function trackFixCadCallFailed(props: { code: CallErrorCode }) {
  capture('fix_cad_call_failed', { ...props });
}

export function trackFixCadClaimFlagged(props: { rule: ClaimRuleId }) {
  capture('fix_cad_claim_flagged', { ...props });
}

export function trackFixCadCallEnded(props: { seconds: number; tool_calls: number; claim_flags: number; typed: number }) {
  capture('fix_cad_call_ended', { ...props });
}

// Ruby survey calls (admin campaigns, /talk links). Counts only: never the token, the words or a name.
export interface SurveyCallEndedProps { seconds: number; tool_calls: number; typed: number }
export interface SurveyCampaignSavedProps { questions: number; invites: number; is_new: boolean }

export function trackSurveyLinkOpened(props: { found: boolean }) {
  capture('survey_link_opened', { ...props });
}

export function trackSurveyCallStarted(props: { language: string }) {
  capture('survey_call_started', { ...props });
}

export function trackSurveyCallConnected(props: { connect_ms: number }) {
  capture('survey_call_connected', { ...props });
}

export function trackSurveyCallFailed(props: { code: CallErrorCode }) {
  capture('survey_call_failed', { ...props });
}

export function trackSurveyCallEnded(props: SurveyCallEndedProps) {
  capture('survey_call_ended', { ...props });
}

export function trackSurveyCampaignSaved(props: SurveyCampaignSavedProps) {
  capture('survey_campaign_saved', { ...props });
}

export function trackSurveyLinkCopied(props: { personal: boolean }) {
  capture('survey_link_copied', { ...props });
}

// Typing to Ruby without a call. Counts only.
export function trackFixCadTextStarted() {
  capture('fix_cad_text_started');
}

export function trackFixCadTextFailed() {
  capture('fix_cad_text_failed');
}

export function trackFixCadTextEnded(props: { messages: number; tool_calls: number; claim_flags: number }) {
  capture('fix_cad_text_ended', { ...props });
}
