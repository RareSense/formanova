import { describe, expect, it, vi } from 'vitest';
import { cleanPanel, createSurveyTools } from './survey-tools';

describe('survey call tools', () => {
  it('shows a tidy side panel and says what was shown', () => {
    const show = vi.fn();
    const run = createSurveyTools({ show, clear: vi.fn(), endCall: () => true });
    const out = run('show_on_side', { title: ' Key  points ', items: [' a ', '', 3, 'b', 'c', 'd', 'e', 'f', 'g'] });
    expect(show).toHaveBeenCalledWith({ title: 'Key points', items: ['a', 'b', 'c', 'd', 'e', 'f'] });
    expect(out.ok).toBe(true);
  });

  it('refuses an empty panel, an unknown tool, and a hang-up with no call', () => {
    const run = createSurveyTools({ show: vi.fn(), clear: vi.fn(), endCall: () => false });
    expect(run('show_on_side', { title: 'x', items: [] }).ok).toBe(false);
    expect(run('open_3d_view', {}).ok).toBe(false);
    expect(run('end_call', { reason: 'done' }).ok).toBe(false);
    expect(cleanPanel({ items: ['a'] })).toBeNull();
  });

  it('clears the panel and ends the call', () => {
    const clear = vi.fn();
    const endCall = vi.fn(() => true);
    const run = createSurveyTools({ show: vi.fn(), clear, endCall });
    expect(run('clear_side', {})).toEqual({ ok: true });
    expect(run('end_call', { reason: 'done' })).toEqual({ ok: true });
    expect(clear).toHaveBeenCalled();
    expect(endCall).toHaveBeenCalled();
  });
});
