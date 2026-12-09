/** What both the call and the typed chat do with a claim Ruby was not given. */
import type { ToolOutput, ToolRunner } from '@/lib/ruby-call/delegation';
import type { FixCallContext } from './call-context';
import { checkClaims } from './claim-guard';

/** Same words as the service's refusal line. */
export const REFUSAL = "I don't have that for this piece. I can put it in your improvement request as a question for the team.";

/** The line shown on screen when Ruby says a number she was not given. */
export function truthLine(sentence: string, context: FixCallContext): string {
  if (/weigh|gram/i.test(sentence)) {
    const weight = context.calculated_weight.value;
    return weight ? `Estimated weight: ${weight}` : 'Weight: not available for this piece';
  }
  if (/credit|cost|price|dollar/i.test(sentence)) return `Price: ${context.price_credits.value ?? '140'} credits`;
  if (/size|\bmm\b|millimet|wide|thick|dimension/i.test(sentence)) return 'Size: not available for this piece';
  return 'That number is not in the details of this piece.';
}

/** The card's words are the model's: a number nobody gave must not reach the saved change. */
export function guardTools(run: ToolRunner, known: () => string, onRefused: () => void): ToolRunner {
  return async (name, args): Promise<ToolOutput> => {
    if (name === 'propose_change' && checkClaims(String(args.text ?? ''), known()).includes('number')) {
      onRefused();
      return { ok: false, error: 'That has a number the customer did not give. Use only their words.' };
    }
    return run(name, args);
  };
}
