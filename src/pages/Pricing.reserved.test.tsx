import { render, screen } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import Pricing from './Pricing';

const held = vi.hoisted(() => ({ reserved: 0 }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, initializing: false, loading: false }) }));
vi.mock('@/contexts/CreditsContext', () => ({
  useCredits: () => ({ credits: 300, reserved: held.reserved, available: 300 - held.reserved, loading: false }),
}));
vi.mock('@/lib/auth-api', () => ({ getStoredToken: () => null }));
vi.mock('@/lib/authenticated-fetch', () => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/components/sales/RubyCallDialog', () => ({ RubyCallDialog: () => null }));
vi.mock('@/lib/posthog-events', () => ({ trackRubyCtaClicked: vi.fn() }));

const renderPricing = () =>
  render(
    <HelmetProvider>
      <MemoryRouter>
        <Pricing />
      </MemoryRouter>
    </HelmetProvider>,
  );

describe('Pricing balance line', () => {
  it('shows available and reserved while something is reserved', () => {
    held.reserved = 140;
    renderPricing();
    expect(screen.getByText(/Balance:/).textContent).toBe('Balance: 160 available · 140 reserved');
  });

  it('shows the plain balance otherwise', () => {
    held.reserved = 0;
    renderPricing();
    expect(screen.getByText(/Balance:/).textContent).toBe('Balance: 300 credits');
  });
});
