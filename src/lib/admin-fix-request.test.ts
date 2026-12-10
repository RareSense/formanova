import { describe, expect, it } from 'vitest';

import { readFixRequest } from './admin-fix-request';

const request = {
  schema: 1,
  changes: [
    { text: ' thinner band ', source: 'view', marked_asset_id: 'x', marked_picture: { uri: 'https://api/api/artifacts/aa' } },
    { text: 'bigger stone', source: 'words' },
    { text: '', source: 'words' },
  ],
  images: [{ asset_id: 'y', comment: 'like this', picture: { uri: '/api/artifacts/bb' } }, { asset_id: 'z', comment: '' }],
  edited_request: { words: 'new words', weight: '4 g', size: '  ' },
  notes: 'hello',
  call_session_id: 'fix-1',
};

describe('readFixRequest', () => {
  it('reads the request from the wrapped payload the backend stores', () => {
    const view = readFixRequest({ payload: { user_description: 'old words', fix_request: request } });
    expect(view?.changes).toEqual([
      { n: 1, text: 'thinner band', source: 'view', marked: { url: 'https://api/api/artifacts/aa' } },
      { n: 2, text: 'bigger stone', source: 'words', marked: null },
    ]);
    expect(view?.images).toEqual([
      { n: 1, comment: 'like this', picture: { url: '/api/artifacts/bb' } },
      { n: 2, comment: '', picture: null },
    ]);
    expect(view?.notes).toBe('hello');
    expect(view?.callSessionId).toBe('fix-1');
  });

  it('puts what the customer changed beside what they first asked for, and says when there is no original', () => {
    const view = readFixRequest({ payload: { user_description: 'old words', fix_request: request } });
    expect(view?.edits).toEqual([
      { field: 'Words', original: 'old words', edited: 'new words' },
      { field: 'Weight', original: null, edited: '4 g' },
    ]);
  });

  it('shows the piece and dimensions lines added to the words as their own rows, was -> now', () => {
    const fix = { ...request, edited_request: { words: 'a pear ring, US 7\n\nPiece: Necklace\nDimensions: US 8, 2 mm wide' } };
    const view = readFixRequest({ payload: { user_description: 'a pear ring, US 7', jewelry_type: 'ring', fix_request: fix } });
    expect(view?.edits).toEqual([
      { field: 'Piece', original: 'Ring', edited: 'Necklace' },
      { field: 'Dimensions', original: 'US 7', edited: 'US 8, 2 mm wide' },
    ]);
  });

  it('keeps edited words beside the added lines, and no original dimensions when none were written', () => {
    const fix = { ...request, edited_request: { words: 'a thin ring\n\nDimensions: EU 50' } };
    const view = readFixRequest({ payload: { user_description: 'a ring', fix_request: fix } });
    expect(view?.edits).toEqual([
      { field: 'Words', original: 'a ring', edited: 'a thin ring' },
      { field: 'Dimensions', original: null, edited: 'EU 50' },
    ]);
  });

  it('is null for a run with no request, and ignores a wrong shape', () => {
    expect(readFixRequest({ payload: { prompt: 'x' } })).toBeNull();
    expect(readFixRequest(null)).toBeNull();
    expect(readFixRequest({ payload: { fix_request: 'text' } })).toBeNull();
    expect(readFixRequest({ payload: { fix_request: { changes: 5, images: 'x' } } })).toMatchObject({ changes: [], images: [] });
  });
});
