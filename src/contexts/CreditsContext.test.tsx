import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const balance = vi.hoisted(() => ({ value: {} as Record<string, number> }));
vi.mock('@/lib/credits-api', async (orig) => ({ ...(await orig<object>()), fetchBalance: async () => balance.value }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

import { heldCreditsLabel } from '@/lib/credits-api';
import { CreditsProvider, useCredits } from './CreditsContext';

function Probe() {
  const { credits, available, reserved } = useCredits();
  return <p>{credits === null ? 'loading' : `${credits} | ${heldCreditsLabel(available, reserved) ?? 'nothing held'}`}</p>;
}

describe('reserved credits (owner, 2026-12-07)', () => {
  it.each([
    [{ balance: 300, reserved: 140, available: 160 }, '300 | 160 available · 140 reserved'],
    [{ balance: 300, reserved: 0, available: 300 }, '300 | nothing held'],
  ])('reads what the balance route returns: %o', async (value, shown) => {
    balance.value = value;
    render(
      <CreditsProvider>
        <Probe />
      </CreditsProvider>,
    );
    expect(await screen.findByText(shown)).toBeTruthy();
  });
});
