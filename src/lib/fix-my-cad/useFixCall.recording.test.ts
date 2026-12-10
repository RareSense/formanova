/**
 * The Improve call is recorded like a sales call: the same CallRecorder gets the
 * microphone and Ruby's audio, uploads to the same call-audio address (the
 * session's run id and the call id), and the saved fix call carries the summary.
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CallRecorder, RecordingSummary } from '@/lib/ruby-call/call-recorder';
import type { CallCallbacks, WebRTCCall } from '@/lib/ruby-call/webrtc-call';
import { buildCallContext } from './call-context';
import type { FixSession } from './call-record';
import { useFixCall } from './useFixCall';

vi.mock('@/lib/posthog-events', async (original) => {
  const all = await original<Record<string, unknown>>();
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, typeof v === 'function' ? vi.fn() : v]));
});
const uploader = vi.hoisted(() => vi.fn((workflowId: string | null, callId: string | null) => ({ workflowId, callId })));
vi.mock('@/lib/ruby-call/sales-call-api', async (original) => ({
  ...(await original<typeof import('@/lib/ruby-call/sales-call-api')>()),
  callAudioUploader: uploader,
}));

const SUMMARY: RecordingSummary = {
  mime: 'audio/webm;codecs=opus', final_sha256: 'a'.repeat(64), parts: [{ seq: 0, sha256: 'b'.repeat(64), bytes: 10 }],
  duration_ms: 4000, audio_seen: true, failed_parts: 0,
};
const recorder = {
  prepare: vi.fn(), start: vi.fn(), addRemote: vi.fn(), setUploader: vi.fn(), pageHide: vi.fn(), pageShow: vi.fn(),
  remoteLevel: vi.fn(() => 0), localLevel: vi.fn(() => 0),
  stop: vi.fn(async () => SUMMARY), summary: vi.fn(() => ({ ...SUMMARY, final_sha256: null })),
};

let cb: CallCallbacks;
const turns = [{ role: 'ruby' as const, text: 'Hi, what would you like to change?', start_ms: 0, end_ms: 900 }];
const engine = {
  start: vi.fn(async (options: { createSession: (a: { sdp: string; language: string }) => Promise<unknown> }) => {
    await options.createSession({ sdp: 'offer', language: 'en' });
    cb.onLocalStream?.('mic' as unknown as MediaStream);
    cb.onRemoteStream?.('ruby' as unknown as MediaStream);
    cb.onState?.('live');
    cb.onTranscript?.(turns);
  }),
  end: vi.fn(async () => { cb.onEnded?.({ turns, reason: 'user' }); }),
  appendInstruction: vi.fn(() => true), sendUserText: vi.fn(() => true), toggleMute: vi.fn(), endAfterGoodbye: vi.fn(),
};
const context = () => buildCallContext({
  facts: { words: '', pieceType: '', dimensions: '', metal: '', weightAsked: '', weightMade: '' },
  edits: {}, version: {}, versionName: 'V1', photos: [], pictures: [], changes: [], priceCredits: null, creditsAvailable: null,
});
const controls = {
  read: () => ({ view_open: true, captions_on: true, draft_saved: true, tools_visible: [], tools_enabled: true, view_held: false, changes_count: 0, open_sheet: null, awaiting_tap: false, sent: false }),
  openView: () => {}, setCaptions: () => {}, endCall: () => false,
  screenAction: () => ({ ok: true as const }), setLanguage: () => ({ ok: true as const }),
  showView: () => true, showDrawingTools: () => true, holdView: () => 'held' as const, showExtraTool: () => true, showReference: () => true,
  showImageUpload: () => {}, proposeChange: () => {}, proposeEdit: () => ({ ok: false as const, error: 'x' }), openRequest: () => ({}), openSend: () => {}, openChanges: () => {}, rendered: async () => {},
};

const open = async (onRecord: (s: FixSession) => void) => {
  const hook = renderHook(() => useFixCall({
    language: 'en', controls, getContext: context, onRecord,
    createCall: (callbacks) => { cb = callbacks; return engine as unknown as WebRTCCall; },
    createRecorder: () => recorder as unknown as CallRecorder,
    createSession: vi.fn(async (args: { onRun?: (id: string) => void }) => {
      args.onRun?.('wf-fix-1');
      return { sdp: 'answer', greeting: '' };
    }) as never,
  }));
  await act(async () => { await hook.result.current.start(); });
  return hook;
};

beforeEach(() => { vi.clearAllMocks(); });

describe('recording the Improve call', () => {
  it('records the microphone and Ruby, and uploads like sales: the session run id and the call id', async () => {
    const hook = await open(vi.fn());
    expect(recorder.prepare).toHaveBeenCalledOnce();
    expect(recorder.start).toHaveBeenCalledWith('mic');
    expect(recorder.addRemote).toHaveBeenCalledWith('ruby');
    const callId = hook.result.current.snapshot('page_closed')!.sessionId;
    expect(uploader).toHaveBeenCalledWith('wf-fix-1', callId);
    expect(recorder.setUploader).toHaveBeenCalledWith({ workflowId: 'wf-fix-1', callId });
  });

  it('saves the call the moment it ends, with the audio so far, without waiting for the last upload', async () => {
    const onRecord = vi.fn();
    recorder.stop.mockImplementationOnce(() => new Promise<RecordingSummary>(() => {})); // the last upload never finishes
    const hook = await open(onRecord);
    await act(async () => { hook.result.current.end(); });
    expect(recorder.stop).toHaveBeenCalledOnce();
    expect(onRecord).toHaveBeenCalledOnce();
    expect(onRecord.mock.calls[0][0]).toMatchObject({ mode: 'voice', recording: { final_sha256: null, duration_ms: 4000 } });
  });

  it('a tab closed mid-call sends the newest audio and keeps the recording so far', async () => {
    const hook = await open(vi.fn());
    await act(async () => { window.dispatchEvent(new Event('pagehide')); });
    expect(recorder.pageHide).toHaveBeenCalledOnce();
    expect(hook.result.current.snapshot('page_closed')).toMatchObject({ recording: { final_sha256: null, duration_ms: 4000 } });
  });
});
