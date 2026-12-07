import { useEffect, useState } from "react";
import { Link, NavLink, Outlet } from "react-router";
import { useAuth } from "../auth/useAuth";
import { NAV } from "../lib/nav";

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const link = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm ${isActive ? "bg-[var(--ui-page)] font-semibold text-[var(--ui-ink)]" : "text-[var(--ui-ink-2)] hover:bg-[var(--ui-page)] hover:text-[var(--ui-ink)]"}`;

/** The side menu; the same markup serves the desktop column and the phone drawer. */
function SideMenu({ onSignOut, signingOut, name }: { onSignOut: () => void; signingOut: boolean; name: string }) {
  return (
    <div className="flex h-full flex-col gap-6 px-4 py-6">
      <Link to="/" className="px-3 text-[15px] font-semibold leading-tight text-[var(--ui-ink)]">
        Sri Vishnu
        <span className="block text-xs font-normal text-[var(--ui-ink-3)]">Store admin</span>
      </Link>

      <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
        {NAV.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === "/"} className={link}>
            <Icon d={item.icon} />
            {item.label}
          </NavLink>
        ))}
        {/* The public store, outside the admin app: a real page load, new tab. */}
        <a href="/" target="_blank" rel="noopener" className={link({ isActive: false })}>
          <Icon d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
          View store
        </a>
      </nav>

      <div className="flex items-center justify-between gap-2 border-t border-[var(--ui-panel-border)] pt-4">
        <NavLink to="/account" className="min-w-0 flex-1 truncate px-3 text-sm font-medium text-[var(--ui-ink-2)] hover:text-[var(--ui-ink)]">
          {name}
        </NavLink>
        <button type="button" onClick={onSignOut} disabled={signingOut} className="flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-2 text-sm text-[var(--ui-ink-2)] hover:bg-[var(--ui-page)] hover:text-[var(--ui-ink)]">
          <Icon d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </div>
    </div>
  );
}

export function AppLayout() {
  const { state, logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const name = state.status === "authenticated" ? state.user.displayName : "Account";

  // Close the phone drawer on Escape (and on any link tap, below).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawerOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  async function handleLogout() {
    setSigningOut(true);
    await logout();
  }

  const menu = <SideMenu onSignOut={handleLogout} signingOut={signingOut} name={name} />;

  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-r border-[var(--ui-panel-border)] bg-white lg:block">{menu}</aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[var(--ui-panel-border)] bg-white/90 px-3 backdrop-blur lg:hidden">
        <button type="button" onClick={() => setDrawerOpen(true)} aria-label="Open menu" aria-expanded={drawerOpen} className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-[var(--ui-page)]">
          <Icon d="M4 7h16M4 12h16M4 17h16" />
        </button>
        <Link to="/" className="truncate text-sm font-semibold">Store admin</Link>
        <a href="/" target="_blank" rel="noopener" className="flex h-11 items-center px-2 text-sm text-[var(--ui-blue)]">View store</a>
      </header>

      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/30" onClick={() => setDrawerOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-white shadow-xl" onClick={(e) => (e.target as HTMLElement).closest("a") && setDrawerOpen(false)}>{menu}</aside>
        </div>
      )}

      <main className="mx-auto w-full min-w-0 max-w-5xl flex-1 px-4 py-6 sm:px-8 sm:py-10">
        <Outlet />
      </main>
    </div>
  );
}
