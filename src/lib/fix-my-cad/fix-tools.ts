/**
 * Runs the screen tools the Improve My CAD call asks for. The screen it drives can
 * only SHOW things: there is no way from here to add, edit, remove or send,
 * because only the user's own tap does that. Every result is the screen as it
 * really is after rendering.
 */
import type { ToolOutput, ToolRunner } from '@/lib/ruby-call/delegation';
import { RUBY_FIELD, type EditField, type EditReading } from './request-edit';

export const VIEWS = ['front', 'side', 'top', 'back'] as const;
export type FixView = (typeof VIEWS)[number];
export const EXTRA_TOOLS = ['colour', 'pen', 'text', 'thick', 'eraser'] as const;
export type ExtraTool = (typeof EXTRA_TOOLS)[number];

export interface ScreenState {
  tools_visible: string[];
  /** False while the piece turns or loads: the tools are on screen but greyed. */
  tools_enabled: boolean;
  /** The user is drawing on a held 3D view (it does not turn until the marks are added or cleared). */
  view_held: boolean;
  changes_count: number;
  open_sheet: 'request' | 'changes' | 'send' | null;
  /** A Yes / No card is waiting for the user's tap. */
  awaiting_tap: boolean;
  /** The user's changes were really sent to the team (a started improve). */
  sent: boolean;
}

/** What the call may do to the page. Show-only by design: keep it that way. */
export interface FixScreenControls {
  read(): ScreenState;
  /** False when the 3D view cannot be turned yet. */
  showView(view: FixView): boolean;
  /** False when the piece is still loading. */
  showDrawingTools(): boolean;
  /** Holds the view as it is now, ready for the user to draw on. Never takes unsaved marks away. */
  holdView(): 'held' | 'loading' | 'unsaved_marks';
  showExtraTool(tool: ExtraTool): boolean;
  showReference(label: string): boolean;
  showImageUpload(): void;
  proposeChange(text: string): void;
  /** Shows a Yes / No card changing one request line. Refused (nothing shown) for a value not allowed. */
  proposeEdit(field: EditField, value: string): EditReading & { line?: string };
  openRequest(): Record<string, string>;
  openSend(): void;
  /** Shows the list of changes the user added. It removes nothing. */
  openChanges(): void;
  /** True only when this screen can really send now (build flag on, version improvable). Default false. */
  sendingAvailable?(): boolean;
  /** Resolves once the page has drawn the last request. */
  rendered(): Promise<void>;
}

export function createFixTools(screen: FixScreenControls): ToolRunner {
  const result = async (ok: boolean, extra: ToolOutput = {}): Promise<ToolOutput> => {
    await screen.rendered();
    return { ok, ...screen.read(), ...extra };
  };
  const refused = (error: string) => result(false, { error });

  return async (name, args) => {
    switch (name) {
      case 'get_screen':
        return result(true);
      case 'show_view': {
        const view = VIEWS.find((v) => v === args.view);
        if (!view) return refused('Only front, side, top or back.');
        return screen.showView(view)
          ? result(true, { turned_to: view, say: 'You cannot see it; ask them if this is the side they meant.' })
          : refused('The view could not be turned.');
      }
      case 'show_drawing_tools':
        return screen.showDrawingTools() ? result(true) : refused('The piece is still loading.');
      case 'hold_this_view': {
        const held = screen.holdView();
        if (held === 'unsaved_marks') return refused('They have marks that are not added yet. Ask them to add or close them first.');
        if (held === 'loading') return refused('The piece is still loading.');
        return result(true, {
          you_can_see_it: false,
          say: 'You cannot see this view. Tell them you caught it and to circle the spot; ask what is wrong there.',
        });
      }
      case 'show_extra_tool': {
        const tool = EXTRA_TOOLS.find((t) => t === args.tool);
        if (!tool) return refused('That tool does not exist.');
        return screen.showExtraTool(tool) ? result(true) : refused('The piece is still loading.');
      }
      case 'show_reference':
        return screen.showReference(String(args.label ?? ''))
          ? result(true, { you_can_see_it: false })
          : refused('There is no picture with that name.');
      case 'show_image_upload':
        screen.showImageUpload();
        return result(true, { uploaded: false });
      case 'propose_change': {
        const text = String(args.text ?? '').trim().slice(0, 500);
        if (!text) return refused('There is no change to show.');
        screen.proposeChange(text);
        return result(true, { added: false, say: 'Ask them to tap Yes or No.' });
      }
      case 'propose_request_edit': {
        const key = String(args.field ?? '');
        const field = Object.prototype.hasOwnProperty.call(RUBY_FIELD, key) ? RUBY_FIELD[key] : undefined;
        if (!field) return refused('Only piece, metal, dimensions, weight or words.');
        const shown = screen.proposeEdit(field, String(args.value ?? '').slice(0, 1600));
        if (shown.ok === false) return result(false, { error: shown.error, ...(shown.options ? { options: [...shown.options] } : {}) });
        return result(true, { card: shown.line, changed: false, added: false, say: 'Nothing is changed yet. Ask them to tap Yes or No.' });
      }
      case 'open_my_request': {
        const request = screen.openRequest();
        return result(true, { request });
      }
      case 'open_my_changes':
        if (!screen.read().changes_count) return refused('There are no changes yet.');
        screen.openChanges();
        return result(true);
      case 'open_send_confirm':
        if (screen.read().sent) return refused('The changes were already sent.');
        if (!screen.read().changes_count) return refused('There are no changes yet.');
        screen.openSend();
        return result(true, { sending_available: Boolean(screen.sendingAvailable?.()) });
      default:
        return { ok: false, error: `Unknown tool ${name}` };
    }
  };
}
