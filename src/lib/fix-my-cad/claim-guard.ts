/**
 * Catches a false sentence after Ruby says it. The rules file is a byte copy of
 * the Ruby service's app/fix_cad/claim_rules.json (a test pins its hash), and
 * `checkClaims` mirrors app/fix_cad/claims.py. Change both together; never
 * loosen a rule to make a run pass.
 */
import rules from './claim_rules.json';

export type ClaimRuleId = 'number' | 'sees_picture' | 'denies_screen' | 'claims_added' | 'claims_sent' | 'date_promise' | 'free_or_refund';

export interface ClaimState {
  changes?: number;
  /** A Yes / No card is waiting. */
  awaitingTap?: boolean;
  sent?: boolean;
}

const UNIT_NAMES = Object.keys(rules.units);
const UNITS = Object.values(rules.units).map((words) => `(${words})`).join('|');
const NUMBER = new RegExp(`(?:\\b(${rules.sizeWords})\\s+)?(\\d+(?:[.,]\\d+)*)(?:\\s?(?:${UNITS})(?![a-z]))?`, 'gi');
const matches = (pattern: string, text: string) => new RegExp(pattern, 'i').test(text);

/** Honest spans are cut out first: "nothing has been charged, but I've sent it" is still a claim. */
function claims(rule: { patterns: string[]; honest: string[] }, sentence: string): boolean {
  const left = rule.honest.reduce((text, pattern) => text.replace(new RegExp(pattern, 'gi'), ' | '), sentence);
  return rule.patterns.some((p) => matches(p, left));
}

/** [value, kind]: kind is a unit, "size", or "" for a bare number. */
function quantities(text: string): [string, string][] {
  const cleaned = rules.ignore.reduce((left, pattern) => left.replace(new RegExp(pattern, 'gi'), ' '), text);
  return Array.from(cleaned.matchAll(NUMBER), (m) => {
    let value = m[2].replace(/,/g, '.');
    if (value.includes('.')) value = value.replace(/0+$/, '').replace(/\.$/, '');
    const unit = UNIT_NAMES.find((_, i) => m[3 + i]);
    return [value, unit ?? (m[1] ? 'size' : '')];
  });
}

function inventedNumber(sentence: string, allowed: string): boolean {
  const known = quantities(allowed);
  const wrong = quantities(sentence).some(([value, kind]) =>
    !known.some(([v, k]) => v === value && (!kind || k === kind)));
  if (wrong) return true;
  const spoken = sentence.match(new RegExp(rules.spokenNumber, 'gi')) ?? [];
  return spoken.some((words) => !allowed.toLowerCase().includes(words.toLowerCase()));
}

export const splitSentences = (text: string): string[] =>
  text.replace(/’/g, "'").replace(/\s+/g, ' ').trim().split(/(?<=[.!?]) /).filter(Boolean);

/** Rule ids broken by `text`. `allowed` is the facts plus the customer's own words. */
export function checkClaims(text: string, allowed: string, state: ClaimState = {}): ClaimRuleId[] {
  const done: Record<string, boolean> = {
    added: (state.changes ?? 0) > 0 && !state.awaitingTap,
    sent: Boolean(state.sent),
  };
  const hits = new Set<ClaimRuleId>();
  for (const sentence of splitSentences(text)) {
    if (inventedNumber(sentence, allowed)) hits.add('number');
    for (const rule of rules.rules) {
      if (rule.needs && done[rule.needs]) continue;
      if (claims(rule, sentence)) {
        hits.add(rule.id as ClaimRuleId);
      }
    }
  }
  return [...hits];
}

/** What Ruby is told after a false sentence (short: one append is capped). */
export const claimNote = (id: ClaimRuleId): string =>
  id === 'number' ? rules.numberNote : rules.rules.find((rule) => rule.id === id)!.note;
