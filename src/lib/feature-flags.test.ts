import { afterEach, describe, expect, it, vi } from 'vitest';
import { isCadUploadEnabled, isFixMyCadEnabled, isFixMyCadNoCallEnabled, isFixMyCadSendEnabled, isWeightStlEnabled } from './feature-flags';

describe('CAD rollout allowlists', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('uses env allowlists for gated CAD feature access', () => {
    vi.stubEnv('VITE_WEIGHT_STL_ALLOWLIST_EMAILS', 'maker@example.com');
    vi.stubEnv('VITE_CAD_UPLOAD_ALLOWLIST_EMAILS', 'cad@example.com');

    expect(isWeightStlEnabled('maker@example.com')).toBe(true);
    expect(isCadUploadEnabled('cad@example.com')).toBe(true);
  });

  it('normalizes comma-separated env allowlists and user email casing', () => {
    vi.stubEnv(
      'VITE_CAD_UPLOAD_ALLOWLIST_EMAILS',
      ' first@example.com, SECOND@example.com , , third@example.com ',
    );

    expect(isCadUploadEnabled('second@example.com')).toBe(true);
    expect(isCadUploadEnabled(' THIRD@example.com ')).toBe(true);
    expect(isCadUploadEnabled('missing@example.com')).toBe(false);
  });

  it('disables allowlisted gates when env values or emails are missing', () => {
    expect(isWeightStlEnabled('maker@example.com')).toBe(false);
    expect(isCadUploadEnabled(null)).toBe(false);
  });
});

describe('allowlist gates', () => {
  afterEach(() => vi.unstubAllEnvs());

  // Owner, 2026-11-08: Done For You and Ruby have no allowlist; "*" means nothing to the gates that remain.
  it('"*" never opens a gate', async () => {
    vi.stubEnv('VITE_CAD_UPLOAD_ALLOWLIST_EMAILS', '*');
    const flags = await import('./feature-flags');
    expect(flags.isCadUploadEnabled('other@brand.com')).toBe(false);
    expect('isRubyCallEnabled' in flags).toBe(false);
  });
});

describe('bulk studio gate', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  it('keeps category cards on the legacy wizard unless enabled', async () => {
    vi.resetModules();
    const off = await import('./feature-flags');
    expect(off.studioPathFor('rings')).toBe('/studio/rings');

    vi.stubEnv('VITE_BULK_STUDIO_ENABLED', 'true');
    vi.resetModules();
    const on = await import('./feature-flags');
    expect(on.studioPathFor('rings')).toBe('/studio/bulk/rings');
  });
});

describe('Improve My CAD send flag', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it('is off when absent, empty or anything but "true"', () => {
    expect(isFixMyCadSendEnabled()).toBe(false);
    for (const value of ['', 'false', '1', 'TRUE', 'yes']) {
      vi.stubEnv('VITE_FIX_MY_CAD_SEND', value);
      expect(isFixMyCadSendEnabled()).toBe(false);
    }
  });

  it('is on only for "true"', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_SEND', 'true');
    expect(isFixMyCadSendEnabled()).toBe(true);
  });
});

describe('Revise My CAD no-call flag', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it('is off when absent, empty or anything but "true"', () => {
    expect(isFixMyCadNoCallEnabled()).toBe(false);
    for (const value of ['', 'false', '1', 'TRUE', 'yes']) {
      vi.stubEnv('VITE_FIX_MY_CAD_NO_CALL', value);
      expect(isFixMyCadNoCallEnabled()).toBe(false);
    }
  });

  it('is on only for "true"', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_NO_CALL', 'true');
    expect(isFixMyCadNoCallEnabled()).toBe(true);
  });
});

describe('Revise My CAD visibility (VITE_FIX_MY_CAD_ALLOWLIST_EMAILS)', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it('a list of emails shows it only to them', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'a@example.com');
    expect(isFixMyCadEnabled('a@example.com')).toBe(true);
    expect(isFixMyCadEnabled('b@example.com')).toBe(false);
  });

  it('"*" shows it to every signed-in user, never to a signed-out one', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', '*');
    expect(isFixMyCadEnabled('anyone@example.com')).toBe(true);
    expect(isFixMyCadEnabled(null)).toBe(false);
  });

  it('is off when the variable is absent', () => {
    expect(isFixMyCadEnabled('a@example.com')).toBe(false);
  });
});
