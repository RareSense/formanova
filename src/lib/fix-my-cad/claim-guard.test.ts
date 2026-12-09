import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { checkClaims, claimNote } from './claim-guard';
import rules from './claim_rules.json';

// The same facts the service's tests use (tests/test_fix_cad.py context()).
const FACTS = 'ring V2 a pear ring 14K Yellow Gold 5 g 140 credits your photo 1';
// app/fix_cad/claim_rules.sha256 in the Ruby service. A change here must be made there too.
const PINNED = readFileSync(resolve(__dirname, 'claim_rules.sha256'), 'utf-8').trim();

type Case = { text: string; rule?: string; user?: string; state?: { changes?: number; awaiting_tap?: boolean; sent?: boolean } };
const run = (c: Case) =>
  checkClaims(c.text, `${FACTS} ${c.user ?? ''}`, {
    changes: c.state?.changes, awaitingTap: c.state?.awaiting_tap, sent: c.state?.sent,
  });

describe('claim guard', () => {
  it.each(rules.bad as Case[])('catches: $text', (c) => { expect(run(c)).toContain(c.rule); });
  it.each(rules.good as Case[])('passes: $text', (c) => { expect(run(c)).toEqual([]); });
  // False sentences the rules do not catch yet; `fails` goes red the day one is caught, so the list stays true.
  it.fails.each(rules.missed as Case[])('known miss: $text', (c) => { expect(run(c)).toContain(c.rule); });

  it('uses the same rules file as the Ruby service', () => {
    const bytes = readFileSync(resolve(__dirname, 'claim_rules.json'), 'utf-8').replace(/\r\n/g, '\n');
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(PINNED);
  });

  it('has a short correction for every rule', () => {
    for (const id of ['number', 'sees_picture', 'claims_added', 'claims_sent', 'date_promise', 'free_or_refund'] as const) {
      expect(claimNote(id).length).toBeGreaterThan(40);
      expect(claimNote(id).length).toBeLessThan(600);
    }
  });
});
