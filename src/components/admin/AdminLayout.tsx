import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { ScanEye } from 'lucide-react';

const TABS = [
  { label: 'Promo Codes', to: '/admin/promo-codes' },
  { label: 'Generations', to: '/admin/generations' },
  { label: 'Rhino Users', to: '/admin/rhino-users' },
  { label: 'CAD Queue', to: '/admin/cad-queue' },
  { label: 'Ruby Calls', to: '/admin/ruby-calls' },
  { label: 'Ruby Orders', to: '/admin/ruby-orders' },
  { label: 'Ruby Surveys', to: '/admin/ruby-surveys' },
  { label: 'Feedback', to: '/admin/feedback' },
  { label: 'AI Fixes', to: '/admin/ai-fixes' },
  { label: 'Brands', to: '/admin/brands' },
  { label: 'Preset Library', to: '/admin/preset-library' },
];

/** Pages laid out as a full-width app (own sidebar); the admin header spans the same width so left edges line up. */
const WIDE_PAGES = ['/admin/ruby-surveys'];

export function AdminLayout() {
  const { pathname } = useLocation();
  const wide = WIDE_PAGES.some((p) => pathname.startsWith(p));
  return (
    <div className="min-h-screen bg-background">
      <div className={wide ? 'px-6 pt-6' : 'max-w-5xl mx-auto px-4 md:px-8 pt-8 md:pt-12'}>
        {/* Header */}
        <div className={cn('flex items-center gap-3', wide ? 'mb-4' : 'mb-6')}>
          <ScanEye className="h-6 w-6 text-foreground" />
          <h1 className="text-2xl md:text-3xl font-display font-semibold text-foreground">
            Admin
          </h1>
        </div>

        {/* Tab nav */}
        <nav className="flex gap-1 mb-0 overflow-x-auto overflow-y-hidden whitespace-nowrap shadow-[inset_0_-1px_0_hsl(var(--border))]">
          {TABS.map(({ label, to }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'shrink-0 px-4 py-2 text-sm font-medium border-b-2 transition-colors',
                  isActive
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                )
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </div>

      {/* Page content rendered by nested route */}
      <Outlet />
    </div>
  );
}
