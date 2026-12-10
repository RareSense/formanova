import { describe, expect, it, vi } from 'vitest';

import { buildFixRequest, requestWords, sendLimitReason } from './send-request';
import type { FixDraft } from './storage';

const draft = (over: Partial<FixDraft> = {}): FixDraft => ({
  v: 1,
  changes: [
    { id: 'c1', text: 'thinner band', marks: [], picture: 'data:image/jpeg;base64,m1', source: 'view' },
    { id: 'c2', text: 'bigger stone', marks: [], picture: null, source: 'words' },
  ],
  pictures: [{ id: 'p1', src: 'data:image/jpeg;base64,p1', note: 'like this' }],
  edits: {},
  ...over,
});
const upload = vi.fn(async (src: string) => ({ asset_id: `asset-${src.slice(-2)}` }));

describe('buildFixRequest', () => {
  // Owner 2026-12-10: a comment on a marked picture and a photo marked removed reach whoever improves the CAD.
  it('sends a comment with its change and each photo marked removed as its own line', async () => {
    const body = await buildFixRequest(draft({
      changes: [{ id: 'c1', text: 'thinner band', marks: [], picture: 'data:image/jpeg;base64,m1', source: 'view', note: ' only the left side ' }],
      pictures: [], removedPhotos: [1, 0],
    }), upload);
    expect(body.changes).toEqual([
      { text: 'thinner band\nComment: only the left side', source: 'view', marked_asset_id: 'asset-m1' },
      { text: 'Removed picture 1: do not use their photo 1.', source: 'words' },
      { text: 'Removed picture 2: do not use their photo 2.', source: 'words' },
    ]);
  });

  it('counts a comment in the length limit', () => {
    const long = draft({ changes: [{ id: 'c1', text: 'x', marks: [], picture: null, source: 'words', note: 'y'.repeat(1001) }] });
    expect(sendLimitReason(long)).toMatch(/Change 1 is longer/);
  });

  it('puts the notes in the order the user saw them, pictures by asset id only', async () => {
    const body = await buildFixRequest(draft(), upload);
    expect(body).toEqual({
      schema: 1,
      changes: [
        { text: 'thinner band', source: 'view', marked_asset_id: 'asset-m1' },
        { text: 'bigger stone', source: 'words' },
      ],
      images: [{ asset_id: 'asset-p1', comment: 'like this' }],
    });
    expect(JSON.stringify(body)).not.toContain('data:image');
  });

  it('sends only the request fields the user edited, under the server names', async () => {
    const body = await buildFixRequest(draft({ edits: { words: ' new words ', weightAsked: '5 g', dimensions: '', metal: '  ' } }), upload);
    expect(body.edited_request).toEqual({ words: 'new words', weight: '5 g' });
  });

  it('puts edited dimensions and piece into the words the team gets, after their words', async () => {
    const body = await buildFixRequest(
      draft({ edits: { dimensions: ' US 8, 2 mm wide ', pieceType: 'Necklace' } }), upload, undefined, 'a pear ring, US 7',
    );
    expect(body.edited_request).toEqual({ words: 'a pear ring, US 7\n\nPiece: Necklace\nDimensions: US 8, 2 mm wide' });
    expect('size' in (body.edited_request ?? {})).toBe(false);
  });

  it('adds the lines to their edited words when the words were edited too', async () => {
    const body = await buildFixRequest(draft({ edits: { words: 'a thin ring', dimensions: 'EU 50' } }), upload, undefined, 'old');
    expect(body.edited_request).toEqual({ words: 'a thin ring\n\nDimensions: EU 50' });
    expect(requestWords({ dimensions: 'EU 50' }, '')).toBe('Dimensions: EU 50');
    expect(requestWords({}, 'old')).toBeUndefined();
  });

  it('leaves out edited_request when nothing was edited', async () => {
    expect('edited_request' in (await buildFixRequest(draft(), upload))).toBe(false);
  });

  it('carries the call id when there was a call', async () => {
    expect((await buildFixRequest(draft(), upload, 'sess-1')).call_session_id).toBe('sess-1');
  });

  it('fails as a whole when a picture cannot be saved: nothing half-built', async () => {
    const failing = vi.fn(async () => { throw new Error('picture_not_saved'); });
    await expect(buildFixRequest(draft(), failing)).rejects.toThrow('picture_not_saved');
  });
});

describe('sendLimitReason', () => {
  it('passes a normal draft', () => expect(sendLimitReason(draft())).toBeNull());
  it('needs at least one change', () => expect(sendLimitReason(draft({ changes: [] }))).toMatch(/at least one change/));
  it('refuses more than 20 changes', () => {
    const many = Array.from({ length: 21 }, (_, i) => ({ id: `c${i}`, text: 'x', marks: [], picture: null, source: 'words' as const }));
    expect(sendLimitReason(draft({ changes: many }))).toMatch(/20 changes/);
  });
  it('refuses more than 5 added pictures', () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, src: 'data:x', note: '' }));
    expect(sendLimitReason(draft({ pictures: six }))).toMatch(/5 added pictures/);
  });
  it('refuses a change or comment over 1000 characters, never cutting the words', () => {
    const long = 'a'.repeat(1001);
    expect(sendLimitReason(draft({ changes: [{ id: 'c', text: long, marks: [], picture: null, source: 'words' }] }))).toMatch(/Change 1/);
    expect(sendLimitReason(draft({ pictures: [{ id: 'p', src: 'data:x', note: long }] }))).toMatch(/picture 1/);
  });
  it('refuses an edited field over its limit', () => {
    expect(sendLimitReason(draft({ edits: { words: 'a'.repeat(1501) } }))).toMatch(/request/);
    expect(sendLimitReason(draft({ edits: { metal: 'a'.repeat(1001) } }))).toMatch(/request/);
    expect(sendLimitReason(draft({ edits: { dimensions: '1 mm' } }), 'a'.repeat(1490))).toMatch(/request/);
    expect(sendLimitReason(draft({ edits: { dimensions: '1 mm' } }), 'a'.repeat(1400))).toBeNull();
  });
});
