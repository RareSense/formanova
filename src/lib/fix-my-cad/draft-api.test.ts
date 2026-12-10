import { afterEach, describe, expect, it, vi } from 'vitest';

import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { accountDraft, DRAFT_MAX_BYTES, mergeDrafts } from './draft-api';
import { EMPTY_DRAFT, type FixDraft } from './storage';

vi.mock('@/lib/authenticated-fetch', () => ({ authenticatedFetch: vi.fn() }));
const upload = vi.hoisted(() => vi.fn());
vi.mock('@/lib/microservices-api', () => ({ uploadToAzure: upload }));

const sha = (c: string) => c.repeat(64);
const json = (data: unknown, ok = true, status = 200) => ({ ok, status, json: async () => data }) as Response;
const fetchMock = vi.mocked(authenticatedFetch);
const sentDraft = () => JSON.parse(JSON.parse(fetchMock.mock.calls.at(-1)![1]!.body as string).metadata.fix_draft);

const draft: FixDraft = {
  v: 1, rev: 3, updatedAt: 1000, edits: { dimensions: '7' },
  changes: [{ id: 'c1', text: 'thinner band', source: 'view', picture: 'data:image/jpeg;base64,AAAA',
    marks: [{ id: 'm1', tool: 'circle', colour: '#f00', thick: false, points: [{ x: 0.123456789, y: 0.5 }] }] }],
  pictures: [{ id: 'p1', note: 'like this', src: 'data:image/jpeg;base64,BBBB' }],
};

afterEach(() => { vi.resetAllMocks(); });

describe('the unsent fix in the account', () => {
  it('saves on the CAD version asset, with pictures by reference only', async () => {
    upload.mockImplementation(async (base64: string) => ({
      asset_id: base64.endsWith('AAAA') ? 'img-a' : 'img-b', sas_url: `https://x/artifacts/${sha(base64.endsWith('AAAA') ? 'a' : 'b')}`,
    }));
    fetchMock.mockResolvedValue(json({}));
    await accountDraft.save('ver-1', draft);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/assets/ver-1');
    expect(fetchMock.mock.calls[0][1]!.method).toBe('PATCH');
    // No asset type: the backend refuses 'cad_fix_image' with 422 (staging, 2026-12-10).
    expect(upload.mock.calls.map((c) => c[2])).toEqual([undefined, undefined]);
    const body = fetchMock.mock.calls[0][1]!.body as string;
    expect(body).not.toContain('data:image');
    expect(sentDraft()).toMatchObject({
      v: 1, rev: 3, updated_at: 1000, edits: { dimensions: '7' },
      changes: [{ id: 'c1', text: 'thinner band', image: { asset_id: 'img-a', sha256: sha('a') } }],
      pictures: [{ id: 'p1', note: 'like this', image: { asset_id: 'img-b', sha256: sha('b') } }],
    });
    await accountDraft.save('ver-1', draft);
    expect(upload).toHaveBeenCalledTimes(2); // each picture is uploaded once
  });

  it('is not saved when a picture got no stored file, the server refuses, or it is too big', async () => {
    upload.mockResolvedValue({ asset_id: null, sas_url: 'https://x/not-an-artifact' });
    const other = { ...draft, changes: [], pictures: [{ id: 'p9', note: '', src: 'data:image/jpeg;base64,CCCC' }] };
    await expect(accountDraft.save('ver-1', other)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue(json({}, false, 500));
    await expect(accountDraft.save('ver-1', { ...EMPTY_DRAFT, edits: { dimensions: '7' } })).rejects.toThrow();

    fetchMock.mockClear();
    const huge = { ...EMPTY_DRAFT, edits: { words: 'x'.repeat(DRAFT_MAX_BYTES) } };
    await expect(accountDraft.save('ver-1', huge)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reads it back on another device, pictures fetched with the token', async () => {
    const stored = {
      v: 1, rev: 4, updated_at: 2000, edits: {},
      changes: [{ id: 'c1', text: 'thinner', source: 'view', marks: [], image: { asset_id: 'a', sha256: sha('d') } }],
      pictures: [],
    };
    fetchMock.mockImplementation(async (url) => (String(url).includes('/artifacts/')
      ? { ok: true, status: 200, blob: async () => new Blob(['hi'], { type: 'image/jpeg' }) } as Response
      : json({ metadata: { fix_draft: JSON.stringify(stored) } })));
    const read = await accountDraft.load('ver-1');
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['/api/assets/ver-1', `/api/artifacts/${sha('d')}`]);
    expect(read).toMatchObject({ rev: 4, updatedAt: 2000, changes: [{ id: 'c1', picture: expect.stringMatching(/^data:image\/jpeg;base64,/) }] });
  });

  // Owner 2026-12-10: a comment on a marked picture and a photo marked removed travel with the draft.
  it('keeps comments, times and photos marked removed through a save and a read', async () => {
    upload.mockResolvedValue({ asset_id: 'img-a', sas_url: `https://x/artifacts/${sha('a')}` });
    fetchMock.mockResolvedValue(json({}));
    const withNotes: FixDraft = {
      ...draft, pictures: [], removedPhotos: [1],
      changes: [{ ...draft.changes[0], at: 5, note: 'the left side only' }],
    };
    await accountDraft.save('ver-1', withNotes);
    const saved = sentDraft();
    expect(saved).toMatchObject({ removed_photos: [1], changes: [{ at: 5, note: 'the left side only' }] });
    fetchMock.mockImplementation(async (url) => (String(url).includes('/artifacts/')
      ? { ok: true, status: 200, blob: async () => new Blob(['hi'], { type: 'image/jpeg' }) } as Response
      : json({ metadata: { fix_draft: JSON.stringify({ ...saved, removed_photos: [1, -1, 'x'] }) } })));
    expect(await accountDraft.load('ver-1')).toMatchObject({ removedPhotos: [1], changes: [{ note: 'the left side only', at: 5 }] });
  });

  it('knows "no draft" from "could not read"', async () => {
    fetchMock.mockResolvedValue(json({ metadata: null }));
    await expect(accountDraft.load('ver-1')).resolves.toBeNull();
    fetchMock.mockResolvedValue(json({}, false, 500));
    await expect(accountDraft.load('ver-1')).rejects.toThrow();
  });

  it('merges by id so a failed read never costs the other device its changes', () => {
    const server: FixDraft = { ...EMPTY_DRAFT, changes: [{ id: 'old', text: 'a', marks: [], picture: null, source: 'words' }], edits: { dimensions: '6' } };
    const merged = mergeDrafts(server, draft);
    expect(merged.changes.map((c) => c.id)).toEqual(['old', 'c1']);
    expect(merged.edits).toEqual({ dimensions: '7' });
  });
});
