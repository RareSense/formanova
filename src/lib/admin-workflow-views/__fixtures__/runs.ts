/**
 * Admin detail responses per workflow family, shaped like GET /api/admin/generations/{id}
 * after normalizeAdminGenerationDetail. Field names follow the workflow specs
 * (temporal-agentic-pipeline docs/superpowers/specs/2026-07-06-pricing-restructure-workflows-final.yaml,
 * src/resources/tools.yaml) and the tool services (FormaNova_cad_to_catalog cad_fastload /
 * place_in_scene, FormaNova_cad_toolkit llm_caller). Outputs are denormalised (https://api/...
 * /api/artifacts/<sha>); a raised tool failure is recorded as { error }. Test data only.
 */
import type { AdminGenerationDetail, AdminGenerationStep } from '@/lib/admin-generations-api';

export const sha = (n: number) => n.toString(16).padStart(64, '0');
export const proxy = (n: number) => `/api/artifacts/${sha(n)}`;
const api = (n: number) => `https://api.formanova.ai/api/artifacts/${sha(n)}`;
const art = (n: number, type = 'image/png', bytes?: number) => ({ uri: api(n), type, sha256: sha(n), ...(bytes ? { bytes } : {}) });

const step = (tool_name: string, output: unknown, input: unknown = {}, took_ms: number | null = 1500): AdminGenerationStep => ({
  tool_name, took_ms, at: '2026-11-01T10:00:05Z', input, output,
});

const base = (workflow_name: string, actual: number, provider: number): Omit<AdminGenerationDetail, 'input_payload' | 'steps'> => ({
  workflow_id: `wf-${workflow_name}`,
  workflow_name,
  status: 'completed',
  user_email: 'brand@shop.co',
  user_type: 'jewelry_brand',
  is_paying: true,
  created_at: '2026-11-01T10:00:00Z',
  finished_at: '2026-11-01T10:02:00Z',
  actual_cost: actual,
  total_provider_cost: provider,
  feedback: null,
});

export const productShotRun = (): AdminGenerationDetail => ({
  ...base('Product_shot_pipeline_higher_tier', 28, 56),
  input_payload: {
    jewelry_image_url: api(1),
    jewelry_image_urls: [api(1), api(2)],
    inspiration_image_url: api(3),
    category: 'earrings',
    user_art_direction: 'warm white marble, soft morning light',
    aspect_ratio: '4:5',
    image_size: '2K',
  },
  steps: [
    step('analyze_jewelry_pdp', { result: {
      category: 'earrings', same_piece: true, images: [{ index: 0, view: 'front' }], pattern: 'pair',
      identity: 'gold hoop earring', summary: 'a pair of gold hoops shown front',
      art_direction: { surface: 'white marble', lighting: 'soft morning light' }, idempotency_key: 'k1',
    } }),
    step('prepare_jewelry_request_pdp_higher_tier', {
      prompt: 'Product photograph of a pair of gold hoop earrings on warm white marble, soft morning light.',
      jewelry_image: art(1), jewelry_images: [art(1), art(2)], inspiration_image: art(3),
      category: 'earrings', aspect_ratio: '4:5', image_size: '2K',
    }),
    step('generate_jewelry_image_pdp_higher_tier', { error: 'HTTP 504 from generate_jewelry_image_pdp_higher_tier: upstream timed out' }),
    step('generate_jewelry_image_pdp_higher_tier', { image: art(4), output_url: api(4), mime_type: 'image/png', category: 'earrings', image_b64: null }, {}, 41000),
  ],
});

export const photoshoot4kRun = (): AdminGenerationDetail => ({
  ...base('jewelry_photoshoots_generator_higher_tier_4k', 20, 28),
  input_payload: {
    payload: {
      model_image_url: api(10),
      jewelry_image_urls: [api(11)],
      category: 'necklace',
      user_piece: 'emerald pendant necklace',
      user_specs: { chain_length: '45 cm', metal: '18k gold' },
      aspect_ratio: '3:4',
      image_size: '4K',
      upscale_factor: 2,
    },
  },
  steps: [
    step('analyze_onmodel_jewelry', { result: {
      category: 'necklace', items: [{ index: 0, kind: 'pendant necklace', view: 'front' }],
      piece: 'emerald pendant on a fine gold chain', specs: { chain_length: '45 cm' },
      needs_repose: true, pose_match: false, base_desc: 'a woman in a white linen shirt',
    } }),
    step('prepare_jewelry_request_initial_higher_tier', { prompt: 'Place the emerald pendant on the model, chain resting at the collarbone.', model_image: art(10), jewelry_images: [art(11)] }),
    step('generate_jewelry_image_initial_higher_tier', { output_url: api(12), image: art(12) }),
    step('prepare_jewelry_request_polished_higher_tier', { prompt: 'Polish the draft: keep the pendant exact, refine skin and light.' }),
    step('generate_jewelry_image_polished_higher_tier', { error: { type: 'ToolError', message: 'OpenAI 429: rate limited' } }),
    step('generate_jewelry_image_polished_higher_tier', { output_url: api(13), image: art(13) }),
    step('upscale_higher_tier_4k', { image: art(14), status: 'completed' }),
  ],
});

export const designImageRun = (): AdminGenerationDetail => ({
  ...base('design_image_v1', 14, 0),
  input_payload: {
    payload: {
      prompt: 'Make the band thinner and add milgrain',
      images: [
        { role: 'base', artifact: art(20) },
        { role: 'markup', artifact: art(21) },
        { role: 'reference', artifact: art(22) },
      ],
      output: 'render',
      view: 'three_quarter',
      jewelry_type: 'ring',
      dimensions: 'band 2 mm',
    },
  },
  steps: [
    step('formanova_cad_design_image', { result: {
      ok: true, status: 'completed', tool: 'design_image', image_artifact: art(23),
      consistent: false, drift: ['stone is oval, the design shows round'], view: 'three_quarter',
      cost: { total_usd: 0.067, total_tokens: 5200, is_exact: true },
    } }),
  ],
});

/**
 * The real cad_fastload tool answer (FormaNova_cad_to_catalog app/toolkit/tools/cad_fastload/service.py):
 * store() returns { uri: azure://<container>/<prefix>/<yyyy/mm/dd>/<sha>/<name>, type, bytes, sha256 },
 * with the file name only in the path.
 */
const stored = (n: number, type: string, name: string, bytes: number) => ({
  uri: `azure://cad-to-catalog/toolkit/2026/11/02/${sha(n)}/${name}`, type, bytes, sha256: sha(n),
});

export const fastloadRun = (): AdminGenerationDetail => ({
  ...base('cad_to_catalog_fastload', 0, 0),
  input_payload: { payload: { cad_file: { ...art(30, 'model/vnd.3dm', 78_123_456), name: 'pave-halo-ring.3dm' } } },
  steps: [
    step('cad_fastload', {
      skeleton_3dm: stored(31, 'model/vnd.3dm', 'skeleton.3dm', 1_200_000),
      meshes: stored(32, 'application/x-cad-to-pictures-meshes+gzip', 'meshes.bin.gz', 40_000_000),
      triangles: 4_750_000, meshed: 3, unmeshed: 0, seconds: 41.2,
    }, {}, 41200),
  ],
});

export const catalogShotRun = (): AdminGenerationDetail => ({
  ...base('cad_to_catalog_shot', 36, 36),
  input_payload: {
    payload: {
      kind: 'photo',
      render_image: art(40),
      background_image: art(41, 'image/jpeg'),
      materials: 'band: Yellow Gold; round x14: Diamond',
      aspect: '4:5',
      resolution: '2K',
      model: 'gemini',
    },
  },
  steps: [
    step('place_in_scene', {
      image: art(42, 'image/jpeg'), ai_image: art(43, 'image/jpeg'),
      prompt: 'Place the ring on the linen, keep its exact shape and metal.',
      aspect: '4:5', fit: 'contain', model: 'gemini-3-pro-image-preview', resolution: '2K', seconds: 38.5,
    }),
  ],
});

export const catalogWhiteRun = (): AdminGenerationDetail => ({
  ...base('cad_to_catalog_shot', 48, 48),
  input_payload: {
    payload: {
      kind: 'white', piece: 'Halo ring', category: 'ring', resolution: '1K',
      pictures: [
        { name: 'front', angle: 'front', metal: 'Yellow Gold', image: art(50) },
        { name: 'side', angle: 'side', metal: null, image: art(51) },
      ],
    },
  },
  steps: [
    step('save_pictures', { images: [{ name: 'front', file: art(52) }, { name: 'side', file: art(53) }], seconds: 1.2 }),
  ],
});

export const cadImproveRun = (): AdminGenerationDetail => ({
  ...base('jewelry_cad_improve', 40, 0),
  input_payload: {
    payload: {
      client_flow: 'image',
      jewelry_type: 'ring',
      user_description: 'make the band thinner',
      reference_image_artifacts: [art(60)],
      material: { alloy: '18k_yellow_gold' },
      llm_tier: 'gpt_6_astra_openai',
      analysis_tier: null,
      // The customer's notes from Improve My CAD (backend resolves the asset ids to pictures).
      fix_request: {
        schema: 1,
        changes: [
          { text: 'thinner band', source: 'view', marked_asset_id: '44444444-4444-4444-8444-444444444444', marked_picture: art(67, 'image/jpeg', 20480) },
          { text: 'bigger centre stone', source: 'words' },
        ],
        images: [{ asset_id: '55555555-5555-4555-8555-555555555555', comment: 'like this', picture: art(68, 'image/jpeg', 30720) }],
        edited_request: { words: 'a ring with a thinner band', weight: '4 g' },
        notes: 'please keep the stone setting',
        call_session_id: 'fix-1',
      },
    },
    cad_improve: {
      set_id: '11111111-1111-4111-8111-111111111111',
      root_asset_id: '22222222-2222-4222-8222-222222222222',
      parent_asset_id: '33333333-3333-4333-8333-333333333333',
    },
  },
  steps: [
    step('formanova_cad_llm_caller', { error: 'HTTP 502 from formanova_cad_llm_caller' }),
    step('formanova_cad_llm_caller', { result: { ok: true, status: 'completed', text: 'code', cost: { total_usd: 0.4123, total_tokens: 18000 } } }),
    step('formanova_cad_ring_publish_result', { result: {
      threedm_artifact: art(61, 'model/vnd.3dm', 2048),
      glb_artifact: art(62, 'model/gltf-binary'),
      stl_artifacts: [art(63, 'model/stl')],
      step_artifacts: [art(64, 'model/step')],
      derivatives: { casting_body: { status: 'completed', files: [{ ...art(65, 'model/stl'), name: 'casting_body.stl' }] } },
      spec_sheet: art(66, 'application/pdf'),
      estimated_metal_mass_g: 4.82,
      validation_status: 'applied',
    } }),
  ],
});

const fixContext = {
  piece_type: { status: 'known', value: 'ring', source: 'requested' },
  changes: ['thinner band'],
  can_send: false,
};

export const fixCadVoiceRun = (): AdminGenerationDetail => ({
  ...base('fix_cad_voice_session', 0, 0),
  input_payload: { payload: { language: 'en', sdp: 'v=0 offer', call_session_id: 'fix-1', fix_context: fixContext } },
  steps: [step('fix_cad_voice_session', { result: { sdp: 'v=0 answer', greeting: 'Start now.', language: 'en' } })],
});

export const fixCadTextRun = (): AdminGenerationDetail => ({
  ...base('fix_cad_text_turn', 0, 0),
  input_payload: { payload: {
    language: 'en', call_session_id: 'fix-1', fix_context: fixContext, previous_id: null, text: 'the band is thick',
    screen_notes: ['The user drew a mark.'], said: [], awaiting_tap: false, tool_outputs: null,
  } },
  steps: [step('fix_cad_text_turn', { result: {
    response_id: 'resp_1', reply: 'Show me where.', flags: [],
    tool_calls: [{ call_id: 'c1', name: 'show_drawing_tools', arguments: '{}' }],
  } })],
});

export const fixCadPostCallRun = (): AdminGenerationDetail => ({
  ...base('fix_cad_post_call', 0, 0),
  input_payload: { payload: {
    purpose: 'cad_fix', cad_asset_id: '33333333-3333-4333-8333-333333333333', call_session_id: 'fix-1', mode: 'text', reason: 'user',
    started_at: '2026-12-09T08:00:00Z', ended_at: '2026-12-09T08:03:00Z',
    turns: [{ role: 'client', text: 'the band is thick' }, { role: 'ruby', text: 'Show me where.' }],
    changes: [{ n: 1, text: 'thinner band', source: 'view', marks: 2, added_in_this_call: true }],
  } },
  steps: [step('fix_cad_save_call', { result: {
    turns: [{ role: 'client', text: 'the band is thick' }], raw_count: 2, clean_count: 2, purpose: 'cad_fix',
  } })],
});

const surveyToken = 'Qx3vT0kq8Zr2Lm9Wn4Yb7Hc1Pd6Fs5Ja0Ue2Ri8OtVg';
const surveyCampaign = {
  id: 'cmp_q4', name: 'Jewellers Q4', goal: 'Learn how small jewellers get product photos today.',
  questions: [{ id: 'q1', text: 'How did you get your last product photos made?', must: true },
    { id: 'q2', text: 'What did that cost you?', must: false }],
  language: 'en', max_minutes: 8, status: 'active', link_token: surveyToken,
  invites: [{ id: 'inv_sam', name: 'Sam Lee', role: 'Owner, Lee Gems', context: 'Met at the fair.', extra_questions: ['How many pieces a month?'],
    avoid: 'Their old supplier.', token: 'Ab3vT0kq8Zr2Lm9Wn4Yb7Hc1Pd6Fs5Ja0Ue2Ri8OtVg', status: 'active' }],
};

export const surveyAdminRun = (): AdminGenerationDetail => ({
  ...base('survey_admin', 0, 0),
  input_payload: { payload: { action: 'save', campaign: surveyCampaign } },
  steps: [step('survey_admin', { result: { campaign: { ...surveyCampaign, updated_at: '2026-12-11T09:00:00+00:00' } } })],
});

export const surveyOpenRun = (): AdminGenerationDetail => ({
  ...base('survey_open', 0, 0),
  input_payload: { payload: { token: surveyToken } },
  steps: [step('survey_open', { result: { found: true, person_name: 'Sam', language: 'en', max_minutes: 8 } })],
});

export const surveyVoiceRun = (): AdminGenerationDetail => ({
  ...base('survey_voice_session', 0, 0),
  input_payload: { payload: { token: surveyToken, language: 'en', sdp: 'v=0 offer', call_session_id: 'srv-1' } },
  steps: [step('survey_voice_session', { result: { sdp: 'v=0 answer', greeting: 'Start now.', language: 'en', max_minutes: 8 } })],
});

export const surveyPostCallRun = (): AdminGenerationDetail => ({
  ...base('survey_post_call', 0, 0),
  input_payload: { payload: {
    purpose: 'survey', token: surveyToken, call_session_id: 'srv-1', reason: 'ruby_closed',
    started_at: '2026-12-11T09:00:00Z', ended_at: '2026-12-11T09:06:00Z',
    turns: [{ role: 'ruby', text: 'Hi Sam, I am Ruby. Shall we continue?' }, { role: 'client', text: 'Sure, we use a studio in town.' }],
    recording: { mime: 'audio/webm', final_sha256: null, parts: [{ seq: 0, sha256: 'c'.repeat(64) }] },
  } },
  steps: [step('survey_save_call', { result: {
    purpose: 'survey', campaign_id: 'cmp_q4', campaign_name: 'Jewellers Q4', invite_id: 'inv_sam', person_name: 'Sam Lee',
    call_session_id: 'srv-1', raw_count: 2, clean_count: 2, reason: 'ruby_closed',
    answers: [{ question_id: 'q1', question: 'How did you get your last product photos made?', status: 'answered', answer: 'A studio in town.' }],
    summary: 'Uses a local studio; cost is the pain.',
    call_kind: 'survey', key_points: ['Uses a studio in town', 'Cost is the main pain'], team_notes: ['Asked about bulk photo pricing.'],
  } })],
});

export const unknownRun = (): AdminGenerationDetail => ({
  ...base('fix_model_shot_higher_tier', 10, 10),
  input_payload: { payload: { fix_instruction: 'remove the second ring', result_image_url: api(70), category: 'ring' } },
  steps: [step('fix_jewelry_image_model_shot_higher_tier', { output_url: api(71), category: 'ring' })],
});

const renamed = (run: AdminGenerationDetail, workflow_name: string): AdminGenerationDetail => ({ ...run, workflow_name, workflow_id: `wf-${workflow_name}` });

/** fix_* (prepare_fix_request* -> fix_jewelry_image*), fields from the fix workflow spec. */
const fixRun = (workflow_name: string, productShot: boolean, size: string): AdminGenerationDetail => ({
  ...base(workflow_name, 10, 10),
  input_payload: {
    payload: {
      generation_type: productShot ? 'product_shot_v1' : 'model_shot_v1',
      result_image_url: api(80),
      jewelry_image_urls: [api(81)],
      ...(productShot ? {} : { model_image_url: api(82), model_description: 'a woman on a balcony' }),
      jewelry_description: 'gold hoop earring',
      fix_instruction: 'the hoop should be thinner',
      category: 'earrings',
      aspect_ratio: '4:5',
      image_size: size,
      source_asset_id: '44444444-4444-4444-8444-444444444444',
    },
  },
  steps: [
    step(productShot ? 'prepare_fix_request_higher_tier' : 'prepare_fix_request', { prompt: 'Fix: make the hoop thinner, keep everything else.' }),
    step(productShot ? 'fix_jewelry_image_product_shot_higher_tier' : 'fix_jewelry_image', { output_url: api(83), image: art(83) }),
    ...(size === '4K' ? [step('upscale_higher_tier_4k', { image: art(84), status: 'completed' })] : []),
  ],
});

/** Low-effort generators: prepare_* -> generate_*. */
const lowPhotoRun = (workflow_name: string, productShot: boolean): AdminGenerationDetail => ({
  ...base(workflow_name, 8, 8),
  input_payload: {
    payload: {
      jewelry_image_url: api(90),
      ...(productShot ? { inspiration_image_url: api(91) } : { model_image_url: api(92) }),
      category: 'ring',
      image_size: '1K',
    },
  },
  steps: [
    step(productShot ? 'describe_jewelry_pdp' : 'prepare_jewelry_request', { description: 'a solitaire ring', prompt: 'Place the ring.' }),
    step(productShot ? 'generate_jewelry_image_pdp' : 'generate_jewelry_image', { output_url: api(93) }),
  ],
});

/** A workflow nobody wrote admin code for: new artifact types, groups and arrays. */
export const syntheticReelRun = (): AdminGenerationDetail => ({
  ...base('synthetic_video_reel_v1', 30, 34),
  input_payload: {
    payload: {
      script: 'Open on the ring turning slowly on black velvet, then cut to a hand wearing it in window light. End on the logo.',
      shots: [
        { name: 'turntable', seconds: 4, still: art(100) },
        { name: 'on hand', seconds: 3, still: art(101, 'image/jpeg') },
      ],
      music: { mood: 'calm', bpm: 84, licensed: true },
      brand_kit: { uri: api(102), type: 'application/zip', bytes: 3_400_000, name: 'brand-kit.zip' },
    },
  },
  steps: [
    step('plan_reel', { result: { beats: ['turn', 'cut', 'logo'], storyboard: art(103), cost: { total_usd: 0.021 } } }),
    step('render_reel', { error: 'GPU worker lost' }),
    step('render_reel', {
      video: { uri: api(104), type: 'video/mp4', bytes: 18_000_000, sha256: sha(104) },
      poster: art(105),
      captions: { uri: api(106), type: 'application/json', sha256: sha(106) },
      frames: 240,
      idempotency_key: 'reel-1',
    }),
  ],
});

/** A second unknown workflow: odd keys, deep nesting, unicode, mixed arrays, unsafe urls. */
export const syntheticOddRun = (): AdminGenerationDetail => ({
  ...base('synthetic_odd_payload_v2', 5, 5),
  input_payload: JSON.parse(JSON.stringify({
    'odd key with spaces': { 'a.b': [1, [2, [3, { deepest: null }]]], '': 'empty key' },
    unicode_ключ: 'значение',
    level1: { level2: { level3: { level4: { level5: { level6: { note: 'six levels down' } } } } } },
    mixed: [1, 'two', true, null, { three: 3 }, []],
    links: {
      docs: 'https://example.com/docs',
      tracker: 'https://tracker.example.com/pixel.gif',
      bad_js: 'javascript:alert(1)',
      bad_svg: 'data:image/svg+xml;base64,PHN2Zz4=',
      inline_png: 'data:image/png;base64,iVBORw0KGgo=',
    },
    input_hash: 'abc123',
  })),
  steps: [
    step('mystery_tool', { result: { verdict: 'ok', scores: { a: 0.91, b: -2 }, model_url: 'https://cdn.example.com/m/ring.glb' } }),
  ],
});

/**
 * One fixture per workflow name the app can start (see workflow-fixtures.test.ts), plus the
 * synthetic unknowns. Every new workflow adds an entry here (AI_RULES.md section 13).
 */
export const FIXTURES: Record<string, () => AdminGenerationDetail> = {
  fix_cad_voice_session: fixCadVoiceRun,
  fix_cad_text_turn: fixCadTextRun,
  fix_cad_post_call: fixCadPostCallRun,
  survey_admin: surveyAdminRun,
  survey_open: surveyOpenRun,
  survey_voice_session: surveyVoiceRun,
  survey_post_call: surveyPostCallRun,
  Product_shot_pipeline: () => lowPhotoRun('Product_shot_pipeline', true),
  Product_shot_pipeline_higher_tier: productShotRun,
  Product_shot_pipeline_higher_tier_4k: () => renamed(productShotRun(), 'Product_shot_pipeline_higher_tier_4k'),
  jewelry_photoshoots_generator: () => lowPhotoRun('jewelry_photoshoots_generator', false),
  jewelry_photoshoots_generator_higher_tier: () => {
    const run = renamed(photoshoot4kRun(), 'jewelry_photoshoots_generator_higher_tier');
    return { ...run, steps: run.steps.slice(0, 6) };
  },
  jewelry_photoshoots_generator_higher_tier_4k: photoshoot4kRun,
  fix_model_shot: () => fixRun('fix_model_shot', false, '1K'),
  fix_product_shot: () => fixRun('fix_product_shot', true, '1K'),
  fix_model_shot_higher_tier: () => fixRun('fix_model_shot_higher_tier', false, '2K'),
  fix_model_shot_higher_tier_4k: () => fixRun('fix_model_shot_higher_tier_4k', false, '4K'),
  fix_product_shot_higher_tier: () => fixRun('fix_product_shot_higher_tier', true, '2K'),
  fix_product_shot_higher_tier_4k: () => fixRun('fix_product_shot_higher_tier_4k', true, '4K'),
  upscale_image: () => ({
    ...base('upscale_image', 12, 12),
    input_payload: { payload: { image: { uri: api(110) }, factor: 2, image_size: '4K' } },
    steps: [step('upscale', { image: art(111), status: 'completed' })],
  }),
  design_image_v1: designImageRun,
  cad_to_catalog_fastload: fastloadRun,
  cad_to_catalog_shot: catalogShotRun,
  cad_to_catalog_shot_white: catalogWhiteRun,
  jewelry_cad_generate: () => {
    const run = renamed(cadImproveRun(), 'jewelry_cad_generate');
    const { cad_improve: _lineage, ...payload } = run.input_payload as Record<string, unknown>;
    return { ...run, input_payload: payload };
  },
  jewelry_cad_improve: cadImproveRun,
  ring_cad_improve: () => renamed(cadImproveRun(), 'ring_cad_improve'),
  ring_cad_nurbs_v1: () => renamed(cadImproveRun(), 'ring_cad_nurbs_v1'),
  synthetic_video_reel_v1: syntheticReelRun,
  synthetic_odd_payload_v2: syntheticOddRun,
};
