/**
 * Starts the Fix My CAD call: its own workflow (`fix_cad_voice_session`), never
 * the sales one, and it sends only the language, the offer and this version's
 * facts. Dev mode (VITE_RUBY_DEV_URL) talks to a local Ruby service.
 */
import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { pollWorkflow } from '@/lib/poll-workflow';
import { isRubyDevMode, parseVoiceSessionResult } from '@/lib/ruby-call/sales-call-api';
import type { SessionAnswer } from '@/lib/ruby-call/webrtc-call';
import type { FixCallContext } from './call-context';

export const FIX_SESSION_WORKFLOW = 'fix_cad_voice_session';
const JSON_HEADERS = { 'Content-Type': 'application/json' };

export async function startFixSession(args: { sdp: string; language: string; context: FixCallContext }): Promise<SessionAnswer> {
  const payload = { language: args.language, sdp: args.sdp, call_session_id: crypto.randomUUID(), fix_context: args.context };
  if (isRubyDevMode()) {
    const base = String(import.meta.env.VITE_RUBY_DEV_URL).trim().replace(/\/+$/, '');
    const res = await fetch(`${base}/dev/fix-voice-session`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    if (!res.ok) throw new Error('fix_session_failed');
    return parseVoiceSessionResult(await res.json());
  }
  const res = await authenticatedFetch(`/api/run/state/${FIX_SESSION_WORKFLOW}`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ payload, return_nodes: ['session'] }),
  });
  if (!res.ok) throw new Error('fix_session_failed');
  const workflowId = (await res.json())?.workflow_id;
  if (!workflowId) throw new Error('fix_session_failed');
  const polled = await pollWorkflow<SessionAnswer>({
    mode: 'status-then-result',
    fetchStatus: () => authenticatedFetch(`/api/status/${workflowId}`),
    fetchResult: () => authenticatedFetch(`/api/result/${workflowId}`),
    resolveState: (data) => {
      const status = data as { runtime?: { state?: string }; state?: string };
      return (status.runtime?.state || status.state || 'unknown').toLowerCase();
    },
    parseResult: parseVoiceSessionResult,
    intervalMs: 700,
    timeoutMs: 60_000,
    max404s: 3,
    maxPollErrors: 5,
    maxResultRetries: 2,
  });
  if (polled.status !== 'completed') throw new Error('fix_session_failed');
  return polled.result;
}
