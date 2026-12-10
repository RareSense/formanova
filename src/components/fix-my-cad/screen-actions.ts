/** Ruby's simple screen actions (close, pick a tool or colour, undo, enlarge or delete a mark), out of FixScreen (AI_RULES §8). */
import type { ActionResult, ScreenAction } from '@/lib/fix-my-cad/fix-tools';

import { MARK_COLOURS } from '@/lib/fix-my-cad/marks';
import type { SurfaceTool } from './MarkSurface';

export interface ScreenActionContext {
  ready: boolean;
  viewOpen: boolean;
  marking: boolean;
  markCount: number;
  canUndo: boolean;
  sheet: boolean;
  submitOpen: boolean;
  big: boolean;
  unsaved: ActionResult;
  marked: (n: number | null) => { id: string } | undefined;
  setViewOpen: (open: boolean) => void;
  setMore: (more: boolean) => void;
  pickTool: (tool: SurfaceTool) => void;
  setColour: (colour: string) => void;
  startMarking: () => void;
  closeSheet: () => void;
  closeSubmit: () => void;
  closeBig: () => void;
  undo: () => void;
  clearMarks: () => void;
  enlarge: (id: string) => void;
  remove: (id: string) => void;
}

export function runScreenAction(action: ScreenAction, n: number | null, c: ScreenActionContext): ActionResult {
  if (action.startsWith('pick_')) {
    if (!c.ready) return { ok: false, error: 'The piece is still loading.' };
    c.setViewOpen(true);
    const picked = action.slice(5) as SurfaceTool;
    if (picked === 'pen' || picked === 'eraser') c.setMore(true);
    c.pickTool(picked);
    return { ok: true };
  }
  if (action.startsWith('colour_')) {
    const wanted = MARK_COLOURS.find((colour) => colour.name.toLowerCase() === action.slice(7));
    if (!wanted) return { ok: false, error: 'That colour is not on the list.' };
    c.setColour(wanted.value);
    c.setMore(true);
    return { ok: true };
  }
  switch (action) {
    case 'close_3d_view':
      if (!c.viewOpen) return { ok: false, error: 'The 3D view is not open.' };
      if (c.marking && c.markCount) return c.unsaved;
      c.startMarking();
      c.closeSheet();
      c.setViewOpen(false);
      return { ok: true };
    case 'close_picture':
      if (!c.marking) return { ok: false, error: 'No picture is open for drawing.' };
      if (c.markCount) return c.unsaved;
      c.startMarking();
      return { ok: true };
    case 'close_panel':
      if (c.sheet) c.closeSheet();
      else if (c.submitOpen) c.closeSubmit();
      else return { ok: false, error: 'No panel is open.' };
      return { ok: true };
    case 'close_big_picture':
      if (!c.big) return { ok: false, error: 'No picture is shown big.' };
      c.closeBig();
      return { ok: true };
    case 'undo_mark':
      if (!c.canUndo) return { ok: false, error: 'There is no mark to undo.' };
      c.undo();
      return { ok: true };
    case 'clear_marks':
      if (!c.markCount) return { ok: false, error: 'There are no marks to clear.' };
      c.clearMarks();
      return { ok: true };
    case 'enlarge_mark': {
      const item = c.marked(n);
      if (!item) return { ok: false, error: 'There is no marked picture with that number.' };
      c.enlarge(item.id);
      return { ok: true };
    }
    case 'delete_mark': {
      const item = c.marked(n);
      if (!item) return { ok: false, error: 'There is no marked picture with that number.' };
      c.remove(item.id);
      return { ok: true };
    }
    default:
      return { ok: false, error: 'That action is not on the list.' };
  }
}
