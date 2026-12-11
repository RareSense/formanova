import { describe, expect, it } from 'vitest';
import type { AdminGenerationDetail } from '@/lib/admin-generations-api';
import { blankCampaign, blankInvite } from './campaign';
import { attribute, callsFor, surveyCallFromDetail } from './survey-calls';

const SHA = 'a'.repeat(64);
const detail = (over: Partial<AdminGenerationDetail> = {}): AdminGenerationDetail => ({
  workflow_id: 'wf-1', workflow_name: 'survey_post_call', status: 'completed', user_email: 'p@x.com', user_type: null,
  is_paying: false, created_at: '2026-12-11T10:00:00Z', finished_at: null, actual_cost: 0, total_provider_cost: 0, feedback: null,
  input_payload: { payload: {
    token: 'tok', started_at: '2026-12-11T09:00:00Z', ended_at: '2026-12-11T09:05:30Z', reason: 'ruby_closed',
    turns: [{ role: 'ruby', text: ' Hi ' }, { role: 'client', text: '' }, { role: 'client', text: 'We use a studio.', start_ms: 4 }],
    recording: { mime: 'audio/webm;codecs=opus', parts: [{ seq: 0, sha256: SHA }] },
  } },
  steps: [{ tool_name: 'survey_save_call', took_ms: 1, at: null, input: {}, output: { result: {
    campaign_id: 'cmp_1', invite_id: 'inv_1', person_name: 'Sam Lee', summary: 'Uses a studio.',
    answers: [{ question_id: 'q1', question: 'How?', status: 'answered', answer: 'A studio.' }, { question_id: 'q2', status: 'odd' }],
  } } }],
  ...over,
});

describe('saved survey calls for the admin', () => {
  it('reads the words, recording, person, answers and summary', () => {
    const row = surveyCallFromDetail(detail());
    expect(row).toMatchObject({
      campaignId: 'cmp_1', inviteId: 'inv_1', personName: 'Sam Lee', summary: 'Uses a studio.', durationSeconds: 330,
      reason: 'ruby_closed', token: 'tok', accountEmail: 'p@x.com',
      turns: [{ role: 'ruby', text: 'Hi' }, { role: 'client', text: 'We use a studio.', start_ms: 4 }],
      recording: { finalSha: null, parts: [{ seq: 0, sha256: SHA }], mime: 'audio/webm' },
    });
    expect(row.answers).toEqual([
      { questionId: 'q1', question: 'How?', status: 'answered', answer: 'A studio.' },
      { questionId: 'q2', question: '', status: 'not_asked', answer: '' },
    ]);
  });

  it('a failed save step still shows the call, named from its link', () => {
    const c = { ...blankCampaign(), id: 'cmp_9', invites: [{ ...blankInvite(), id: 'inv_9', name: 'Ana', token: 'tok' }] };
    const row = surveyCallFromDetail(detail({ status: 'failed', steps: [] }));
    expect(row.campaignId).toBeNull();
    const [named] = attribute([row], [c]);
    expect(named).toMatchObject({ campaignId: 'cmp_9', inviteId: 'inv_9', personName: 'Ana' });
    expect(callsFor([named], 'cmp_9', 'inv_9')).toHaveLength(1);
    expect(callsFor([named], 'cmp_9', 'general')).toHaveLength(0);
  });

  it('older saves read as surveys with no key points or notes', () => {
    expect(surveyCallFromDetail(detail())).toMatchObject({ kind: 'survey', keyPoints: [], teamNotes: [] });
  });

  it('a free call reads its kind, key points and team notes', () => {
    const row = surveyCallFromDetail(detail({ steps: [{ tool_name: 'survey_save_call', took_ms: 1, at: null, input: {}, output: { result: {
      campaign_id: 'cmp_1', call_kind: 'free', summary: 'Made a first CAD.', answers: [],
      key_points: [' Found CAD from Image ', '', 3], team_notes: ['Wants a demo.'],
    } } }] }));
    expect(row).toMatchObject({ kind: 'free', answers: [], summary: 'Made a first CAD.', keyPoints: ['Found CAD from Image'], teamNotes: ['Wants a demo.'] });
  });
});

