// Owner 2026-12-10: "not to the team": customer-facing Improve My CAD words never speak of "the team".
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const DIRS = ['src/components/fix-my-cad', 'src/lib/fix-my-cad'];

/** The code of a file with its comments taken out, so only words that can reach the screen (or Ruby) are left. */
const withoutComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

describe('Improve My CAD wording', () => {
  it('never says "team" in a string the customer or Ruby can get', () => {
    const hits: string[] = [];
    for (const dir of DIRS) {
      for (const name of fs.readdirSync(dir)) {
        // claim_rules.json only lists claims to catch ("it went to the team"), never words to say.
        if (!/\.(tsx?|json)$/.test(name) || /\.test\./.test(name) || name === 'claim_rules.json') continue;
        const text = withoutComments(fs.readFileSync(path.join(dir, name), 'utf8'));
        text.split('\n').forEach((line, i) => { if (/\bteam\b/i.test(line)) hits.push(`${name}:${i + 1}: ${line.trim()}`); });
      }
    }
    expect(hits).toEqual([]);
  });

  // Owner 2026-12-11: never "improved CAD"; it is "your CAD".
  it('never says "improved CAD" in a string the customer or Ruby can get', () => {
    const hits: string[] = [];
    for (const dir of DIRS) {
      for (const name of fs.readdirSync(dir)) {
        if (!/\.(tsx?|json)$/.test(name) || /\.test\./.test(name) || name === 'claim_rules.json') continue;
        const text = withoutComments(fs.readFileSync(path.join(dir, name), 'utf8'));
        text.split('\n').forEach((line, i) => { if (/\bimproved cad\b/i.test(line)) hits.push(`${name}:${i + 1}: ${line.trim()}`); });
      }
    }
    expect(hits).toEqual([]);
  });
});
