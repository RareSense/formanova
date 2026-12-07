import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn();
vi.mock('@/lib/authenticated-fetch', () => ({
  authenticatedFetch: (...args: unknown[]) => fetchMock(...args),
  AuthExpiredError: class AuthExpiredError extends Error {},
}));

import { heldCreditsLabel } from '@/lib/credits-api';
import { createCallTools, type ToolApi, type ToolHost } from './call-tools';
import { panelFromShowArgs } from './panels';
import { postCallSaved } from './sales-call-api';

const host = {} as ToolHost;
const tools = (readAccount: ToolApi['readAccount']) => createCallTools(host, { readAccount } as ToolApi);

beforeEach(() => {
  fetchMock.mockReset();
});

describe('check_account', () => {
  it('returns what was read just now', async () => {
    const account = { cad_requests: [], credits: { balance: 160, reserved: 0, available: 160 } };
    expect(await tools(async () => account)('check_account', {})).toEqual(account);
  });

  it('says it cannot be read instead of returning nothing', async () => {
    const out = await tools(async () => ({ cad_requests: null, credits: null }))('check_account', {});
    expect(out.cad_requests).toContain('cannot be read right now');
    expect(out.credits).toContain('never guess');
  });
});

describe('text panel', () => {
  it('keeps a drafted email whole, with its line breaks', () => {
    const text = `Hello team,\n\n${'a'.repeat(600)}\nThanks`;
    expect(panelFromShowArgs({ kind: 'text', title: 'Your email', text })).toMatchObject({ kind: 'text', text });
  });

  it('refuses instead of cutting a message that is too long, and needs text', () => {
    expect(panelFromShowArgs({ kind: 'text', title: 'x', text: 'a'.repeat(4001) })).toHaveProperty('error');
    expect(panelFromShowArgs({ kind: 'text', title: 'x' })).toHaveProperty('error');
  });
});

describe('reserved credits label', () => {
  it('shows both numbers only while something is reserved', () => {
    expect(heldCreditsLabel(20, 140)).toBe('20 available · 140 reserved');
    expect(heldCreditsLabel(160, 0)).toBeNull();
    expect(heldCreditsLabel(null, 140)).toBeNull();
  });
});

describe('postCallSaved', () => {
  const answer = (runs: unknown[]) => fetchMock.mockResolvedValue({ ok: true, json: async () => runs });
  const payload = { call_session_id: 'c1', ended_at: '2026-12-07T10:00:00.000Z' };

  it('is true only for the same call, as new, and not failed', async () => {
    answer([{ status: 'completed', input: payload }]);
    expect(await postCallSaved(payload)).toBe(true);
    answer([{ status: 'failed', input: payload }]);
    expect(await postCallSaved(payload)).toBe(false);
    answer([{ status: 'completed', input: { ...payload, ended_at: '2026-12-07T09:00:00.000Z' } }]);
    expect(await postCallSaved(payload)).toBe(false);
  });
});
