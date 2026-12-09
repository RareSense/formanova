/**
 * One typed turn with Ruby, for when there is no call (`fix_cad_text_turn`):
 * the same instructions, facts and show-only tools as the call. The page runs
 * the tools she asks for and sends their results in the next turn.
 */
import type { FixCallContext } from './call-context';
import { runFixTool } from './fix-call-api';

export const FIX_TEXT_WORKFLOW = 'fix_cad_text_turn';

export interface FixTextRequest {
  language: string;
  call_session_id: string;
  fix_context: FixCallContext;
  previous_id: string | null;
  text: string | null;
  /** What the user did on screen since the last turn. */
  screen_notes: string[];
  /** The user's earlier messages: numbers in them may be repeated. */
  said: string[];
  awaiting_tap: boolean;
  tool_outputs: { call_id: string; output: string }[] | null;
}

export interface FixTextAnswer {
  response_id: string;
  reply: string;
  tool_calls: { call_id: string; name: string; arguments: string }[];
  /** Claim rules the service caught; the reply it sends is already safe. */
  flags: string[];
}

function findAnswer(node: unknown, level = 0): Record<string, unknown> | null {
  if (!node || typeof node !== 'object' || level > 5) return null;
  if (typeof (node as Record<string, unknown>).response_id === 'string') return node as Record<string, unknown>;
  for (const child of Object.values(node)) {
    const found = findAnswer(child, level + 1);
    if (found) return found;
  }
  return null;
}

export function parseTextAnswer(data: unknown): FixTextAnswer {
  const found = findAnswer(data);
  if (!found) throw new Error('fix_text_failed');
  return {
    response_id: found.response_id as string,
    reply: typeof found.reply === 'string' ? found.reply : '',
    tool_calls: Array.isArray(found.tool_calls) ? (found.tool_calls as FixTextAnswer['tool_calls']) : [],
    flags: Array.isArray(found.flags) ? (found.flags as string[]) : [],
  };
}

export function runFixTextTurn(request: FixTextRequest): Promise<FixTextAnswer> {
  return runFixTool(FIX_TEXT_WORKFLOW, '/dev/fix-text-turn', request, 'turn', parseTextAnswer);
}
