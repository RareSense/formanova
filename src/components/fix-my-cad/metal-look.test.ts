import { describe, expect, it } from 'vitest';

import { metalLookFor } from './metal-look';

describe('metal look for the live preview', () => {
  it('is the CAD page look of the named metal, null for none or one not on the list', () => {
    expect(metalLookFor('18K White Gold (nickel)')).toBe('gold-white-polished');
    expect(metalLookFor('14K Rose Gold')).toBe('gold-rose-polished');
    expect(metalLookFor('Sterling Silver 925')).toBe('silver-natural-polished');
    expect(metalLookFor('')).toBeNull();
    expect(metalLookFor(null)).toBeNull();
    expect(metalLookFor('Copper')).toBeNull();
  });
});
