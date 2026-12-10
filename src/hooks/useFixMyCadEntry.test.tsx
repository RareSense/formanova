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
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'owner@example.com' } }) }));

const mounts = vi.fn();
function CadPage() {
  useEffect(() => { mounts(); }, []);
  const { pathname, search } = useLocation();
  const fix = useFixMyCadEntry('owner@example.com', 'u1', 'a2');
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

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe('Revise My CAD entry', () => {
  it('leaves the button off for people off the allow list', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', '');
    view();
    expect(screen.queryByRole('button', { name: 'Revise My CAD' })).toBeNull();
  });

  it('opens a popup with one title and two options of the same style, nothing else', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Revise My CAD' }));
    const dialog = screen.getByRole('dialog');
    expect(screen.getByRole('heading', { name: 'How do you want to revise?' })).toBeTruthy();
    const options = Array.from(dialog.querySelectorAll('button[data-option]'));
    expect(options.map((b) => b.textContent)).toEqual(['Talk it through', 'Mark it up']);
    // The short line sits under each button and describes it.
    expect(screen.getByRole('button', { name: 'Talk it through' }).getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByText('Call with AI and draw.')).toBeTruthy();
    expect(screen.getByText('Draw and write, no call.')).toBeTruthy();
    expect(dialog.querySelectorAll('p')).toHaveLength(2);
    expect(options[0].className).toBe(options[1].className);
    // Plain and flat (owner): no shadow, glow or ring on the popup or its options.
    expect(dialog.className).toContain('shadow-none');
    expect(`${dialog.className} ${options[0].className}`).not.toMatch(/shadow-(?!none)|ring-[1-9]|blur|glow/);
    expect(screen.getByRole('heading').className).toContain('normal-case');
    expect(dialog.querySelector('select, [role="combobox"]')).toBeNull();
    expect(dialog.textContent).not.toMatch(/team/i);
    // The dialog takes focus on open, not an option (no ring on open).
    expect(options).not.toContain(document.activeElement);
  });

  it.each([['Talk it through', 'call'], ['Mark it up', 'nocall']])('%s opens the screen over the page in %s mode, the page stays mounted', (label, mode) => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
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
    view('/image-to-cad?tab=2');
    fireEvent.click(screen.getByRole('button', { name: 'Revise My CAD' }));
    fireEvent.click(screen.getByRole('button', { name: /^Mark it up/ }));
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
    fireEvent.click(screen.getByRole('button', { name: /^Talk it through/ }));
    return waitFor(() => expect(screen.getByText('overlay call a7')).toBeTruthy());
  });

  it('an old link for someone off the allow list just opens the CAD page', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', '');
    view('/image-to-cad/fix/a7');
    expect(screen.getByTestId('at').textContent).toBe('/image-to-cad');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
