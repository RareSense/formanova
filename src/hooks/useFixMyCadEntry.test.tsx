/**
 * Revise My CAD on the CAD page (owner 2026-12-10): a two-option popup, then the
 * screen over the page; the page under it is never unmounted, so closing shows it as it was.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FixMyCAD from '@/pages/FixMyCAD';
import { useFixMyCadEntry } from './useFixMyCadEntry';

const overlay = vi.fn();
vi.mock('@/components/fix-my-cad/FixMyCadOverlay', () => ({
  default: (props: { mode: string; assetId: string; from: string; onClose: () => void }) => {
    overlay(props);
    return <div>overlay {props.mode} {props.assetId}<button type="button" onClick={props.onClose}>shut</button></div>;
  },
}));
const admin = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/admin-utils', () => ({ isAdminEmail: () => admin.on }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'owner@example.com' } }) }));

const directHost = vi.hoisted(() => ({ on: false, fn: vi.fn() }));
const mounts = vi.fn();
function CadPage() {
  useEffect(() => { mounts(); }, []);
  const { pathname, search } = useLocation();
  const fix = useFixMyCadEntry('owner@example.com', 'u1', 'a2', directHost.on ? directHost.fn : undefined);
  return (
    <div>
      <span data-testid="at">{`${pathname}${search}`}</span>
      {fix.press && <button type="button" onClick={fix.press}>Revise My CAD</button>}
      {fix.element}
    </div>
  );
}
const view = (entry: string | { pathname: string; state: unknown } = '/image-to-cad') => render(
  <MemoryRouter initialEntries={[entry]}>
    <Routes>
      <Route path="/image-to-cad" element={<CadPage />} />
      <Route path="/text-to-cad" element={<CadPage />} />
      <Route path="/image-to-cad/fix/:assetId" element={<FixMyCAD />} />
    </Routes>
  </MemoryRouter>,
);

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); admin.on = false; directHost.on = false; sessionStorage.clear(); });

describe('Revise My CAD entry', () => {
  it('leaves the button off for people off the allow list', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', '');
    view();
    expect(screen.queryByRole('button', { name: 'Revise My CAD' })).toBeNull();
  });

  it('with the no-call flag on, shows two cards (icon, title, line, button) and the footer, nothing else', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
    vi.stubEnv('VITE_FIX_MY_CAD_NO_CALL', 'true');
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Revise My CAD' }));
    const dialog = screen.getByRole('dialog');
    expect(screen.getByRole('heading', { name: 'How do you want to revise your CAD?' })).toBeTruthy();
    const options = Array.from(dialog.querySelectorAll('button[data-option]'));
    expect(options.map((b) => b.textContent)).toEqual(['Start AI call', 'Revise manually']);
    for (const words of ['Talk to AI', 'Speak and draw on your CAD to explain changes.', 'Draw and write',
      'Mark your CAD and write what needs to change.', 'Review your changes before submitting.']) {
      expect(screen.getByText(words)).toBeTruthy();
    }
    expect(dialog.querySelectorAll('section svg')).toHaveLength(2);
    // Thin borders, no shadow or glow; the site's display heading.
    expect(dialog.className).toContain('shadow-none');
    expect(dialog.className).not.toMatch(/shadow-(?!none)|blur|glow/);
    expect(screen.getByRole('heading').className).toContain('font-display');
    expect(dialog.querySelector('select, [role="combobox"]')).toBeNull();
    expect(dialog.textContent).not.toMatch(/team/i);
    // The dialog takes focus on open, not an option (no ring on open).
    expect(options).not.toContain(document.activeElement);
  });

  // Owner 2026-12-10: "Mark it up" stays hidden until the second option is decided.
  it('with the no-call flag off, offers only the Talk to AI card under "Revise your CAD"', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Revise My CAD' }));
    const dialog = screen.getByRole('dialog');
    expect(screen.getByRole('heading', { name: 'Revise your CAD' })).toBeTruthy();
    expect(Array.from(dialog.querySelectorAll('button[data-option]')).map((b) => b.textContent)).toEqual(['Start AI call']);
    expect(screen.getByText('Talk to AI')).toBeTruthy();
    expect(screen.getByText('Speak and draw on your CAD to explain changes.')).toBeTruthy();
    expect(dialog.textContent).not.toMatch(/draw and write|revise manually/i);
  });

  it('offers Talk to AI and Submit directly; Submit now runs the old Improve press and opens no screen', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
    directHost.on = true;
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Revise My CAD' }));
    const dialog = screen.getByRole('dialog');
    expect(screen.getByRole('heading', { name: 'How do you want to revise your CAD?' })).toBeTruthy();
    expect(Array.from(dialog.querySelectorAll('button[data-option]')).map((b) => b.textContent)).toEqual(['Start AI call', 'Submit now']);
    expect(screen.getByText('Submit directly')).toBeTruthy();
    expect(screen.getByText('Improve your CAD now, no call.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Submit now' }));
    expect(directHost.fn).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(overlay).not.toHaveBeenCalled();
  });

  it('never shows the no-call link to someone who is not an admin', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Revise My CAD' }));
    expect(screen.queryByRole('button', { name: 'Show no-call option' })).toBeNull();
  });

  it('an admin can show Draw and write with a small link; it stays shown for the tab', async () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
    admin.on = true;
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Revise My CAD' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show no-call option' }));
    expect(screen.getByRole('heading', { name: 'How do you want to revise your CAD?' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show no-call option' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Revise manually' }));
    await waitFor(() => expect(screen.getByText('overlay nocall a2')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'shut' }));
    fireEvent.click(screen.getByRole('button', { name: 'Revise My CAD' }));
    expect(screen.getByRole('button', { name: 'Revise manually' })).toBeTruthy();
  });

  it('with the flag on, admins see both options and no link', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
    vi.stubEnv('VITE_FIX_MY_CAD_NO_CALL', 'true');
    admin.on = true;
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Revise My CAD' }));
    expect(screen.getByRole('button', { name: 'Revise manually' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show no-call option' })).toBeNull();
  });

  it.each([['Start AI call', 'call'], ['Revise manually', 'nocall']])('%s opens the screen over the page in %s mode, the page stays mounted', (label, mode) => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
    vi.stubEnv('VITE_FIX_MY_CAD_NO_CALL', 'true');
    view('/image-to-cad?tab=2');
    fireEvent.click(screen.getByRole('button', { name: 'Revise My CAD' }));
    fireEvent.click(screen.getByRole('button', { name: label }));
    return waitFor(() => expect(screen.getByText(`overlay ${mode} a2`)).toBeTruthy()).then(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(overlay).toHaveBeenLastCalledWith(expect.objectContaining({ from: '/image-to-cad?tab=2' }));
      expect(mounts).toHaveBeenCalledOnce();
    });
  });

  it('closing the screen leaves the page as it was: same address, never remounted', async () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
    vi.stubEnv('VITE_FIX_MY_CAD_NO_CALL', 'true');
    view('/image-to-cad?tab=2');
    fireEvent.click(screen.getByRole('button', { name: 'Revise My CAD' }));
    fireEvent.click(screen.getByRole('button', { name: 'Revise manually' }));
    fireEvent.click(await screen.findByRole('button', { name: 'shut' }));
    expect(screen.queryByText(/overlay/)).toBeNull();
    expect(screen.getByTestId('at').textContent).toBe('/image-to-cad?tab=2');
    expect(mounts).toHaveBeenCalledOnce();
  });

  it('closing the popup (Escape) opens nothing and changes nothing', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Revise My CAD' }));
    act(() => { fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' }); });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(overlay).not.toHaveBeenCalled();
    expect(screen.getByTestId('at').textContent).toBe('/image-to-cad');
  });

  it('an old /image-to-cad/fix link opens the popup over the CAD page it came from', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
    view({ pathname: '/image-to-cad/fix/a7', state: { from: '/text-to-cad' } });
    expect(screen.getByTestId('at').textContent).toBe('/text-to-cad');
    fireEvent.click(screen.getByRole('button', { name: 'Start AI call' }));
    return waitFor(() => expect(screen.getByText('overlay call a7')).toBeTruthy());
  });

  it('an old link for someone off the allow list just opens the CAD page', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', '');
    view('/image-to-cad/fix/a7');
    expect(screen.getByTestId('at').textContent).toBe('/image-to-cad');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
