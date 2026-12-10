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

/** Simple screen actions the customer asks for (owner 2026-12-10). Never adds a change, edits a value or submits. */
export const SCREEN_ACTIONS = [
  'close_3d_view', 'close_picture', 'close_panel', 'close_big_picture',
  'pick_circle', 'pick_arrow', 'pick_point', 'pick_pen', 'pick_text', 'pick_eraser',
  'colour_green', 'colour_red', 'colour_blue', 'colour_yellow', 'colour_white',
  'undo_mark', 'clear_marks', 'enlarge_mark', 'delete_mark',
] as const;
export type ScreenAction = (typeof SCREEN_ACTIONS)[number];
/** What a screen action did: done, or why not (shown to Ruby as is). */
export type ActionResult = { ok: true } | { ok: false; error: string };

export interface ScreenState {
  /** The 3D view of their piece (with their photos and request) is open. Closed at the start: Ruby asks first. */
  view_open: boolean;
  /** Her words are written on screen as live captions. */
  captions_on: boolean;
  /** Their changes are saved as a draft (on the account or this device), so they can come back to them. */
  draft_saved: boolean;
  tools_visible: string[];
  /** False while the piece turns or loads: the tools are on screen but greyed. */
  tools_enabled: boolean;
  /** The user is drawing on a held 3D view (it does not turn until the marks are added or cleared). */
  view_held: boolean;
  changes_count: number;
  open_sheet: 'request' | 'changes' | 'send' | null;
  /** A Yes / No card is waiting for the user's tap. */
  awaiting_tap: boolean;
  /** The user's changes were really submitted (a started improve). */
  sent: boolean;
}

/** What the call may do to the page. Show-only by design: keep it that way. */
export interface FixScreenControls {
  read(): ScreenState;
  /** Opens the 3D view (only after they said yes). */
  openView(): void;
  setCaptions(on: boolean): void;
  /** One simple action from SCREEN_ACTIONS; `number` names a marked picture for enlarge_mark / delete_mark. */
  screenAction(action: ScreenAction, number: number | null): ActionResult;
  /** Switches the call language on screen; refused for a language Ruby does not speak. */
  setLanguage(code: string): ActionResult;
  /** Hangs up once her goodbye has been heard. False when there is no call to end (typed chat). */
  endCall(): boolean;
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
      case 'open_3d_view':
        screen.openView();
        return result(true, { you_can_see_it: false });
      case 'set_captions': {
        if (typeof args.on !== 'boolean') return refused('on must be true or false.');
        screen.setCaptions(args.on);
        return result(true);
      }
      case 'screen_action': {
        const action = SCREEN_ACTIONS.find((a) => a === args.action);
        if (!action) return refused('That action is not on the list.');
        const n = typeof args.number === 'number' && Number.isInteger(args.number) ? args.number : null;
        const done = screen.screenAction(action, n);
        return done.ok ? result(true, { done: action }) : refused('error' in done ? done.error : 'It did not happen.');
      }
      case 'set_language': {
        const done = screen.setLanguage(String(args.code ?? '').trim().toLowerCase());
        return done.ok ? result(true) : refused('error' in done ? done.error : 'It did not happen.');
      }
      case 'end_call':
        return screen.endCall() ? result(true, { ending: true }) : refused('There is no call to end; this is the typed chat.');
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
