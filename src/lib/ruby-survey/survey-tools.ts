/**
 * The survey call's three browser tools (Ruby app/survey/tool_defs.py): a short side panel, taking it away,
 * and the hang-up. Each answers {ok} so Ruby only says what really happened.
 */
import type { ToolOutput } from '@/lib/ruby-call/delegation';

export interface SidePanel {
  title: string;
  items: string[];
}

export interface SurveyScreen {
  show(panel: SidePanel): void;
  clear(): void;
  /** Hangs up after Ruby's goodbye; false when there is no call. */
  endCall(): boolean;
}

const MAX_ITEMS = 6;
const MAX_TITLE = 60;
const MAX_ITEM = 140;

/** A tidy panel, or null when there is nothing worth showing. */
export function cleanPanel(args: Record<string, unknown>): SidePanel | null {
  const title = typeof args.title === 'string' ? args.title.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE) : '';
  const items = (Array.isArray(args.items) ? args.items : [])
    .filter((i): i is string => typeof i === 'string')
    .map((i) => i.replace(/\s+/g, ' ').trim().slice(0, MAX_ITEM))
    .filter(Boolean)
    .slice(0, MAX_ITEMS);
  return title && items.length ? { title, items } : null;
}

export function createSurveyTools(screen: SurveyScreen) {
  return (name: string, args: Record<string, unknown>): ToolOutput => {
    switch (name) {
      case 'show_on_side': {
        const panel = cleanPanel(args);
        if (!panel) return { ok: false, error: 'Needs a short title and at least one item.' };
        screen.show(panel);
        return { ok: true, shown: panel };
      }
      case 'clear_side':
        screen.clear();
        return { ok: true };
      case 'end_call':
        return screen.endCall() ? { ok: true } : { ok: false, error: 'There is no call to end.' };
      default:
        return { ok: false, error: `Unknown tool ${name}` };
    }
  };
}
