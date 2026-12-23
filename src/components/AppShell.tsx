'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

type NavItem = { href: string; label: string; icon: string };

export default function AppShell({
  items,
  role,
  userName,
  children,
}: {
  items: NavItem[];
  role: 'ADMIN' | 'CUSTOMER';
  userName: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/');
    router.refresh();
  }

  return (
    <div className="flex min-h-screen">
      {/* Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col bg-navy text-white md:flex">
        <div className="flex items-center gap-2 px-5 py-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/maersk-banner.jpg" alt="Maersk" className="h-9 w-9 rounded-lg object-cover ring-1 ring-white/20" />
          <div>
            <div className="text-sm font-bold leading-tight">Maersk ICTDPS</div>
            <div className="text-[11px] text-blue-200">{role === 'ADMIN' ? 'Admin Portal' : 'Customer Portal'}</div>
          </div>
        </div>
        <div className="mt-2 flex flex-1 flex-col gap-1 px-3">
          {items.map((it) => {
            const active = pathname === it.href || (it.href !== '/admin' && it.href !== '/customer' && pathname.startsWith(it.href));
            return (
              <Link
                key={it.href}
                href={it.href}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  active ? 'bg-primary text-navy' : 'text-blue-100 hover:bg-navy-800'
                }`}
              >
                <span className="text-base">{it.icon}</span>
                {it.label}
              </Link>
            );
          })}
        </div>
      </aside>

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
          <div className="text-sm font-semibold text-slate-600">
            {role === 'ADMIN' ? 'Operations Console' : 'My Shipments'}
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <div className="text-sm font-semibold text-navy">{userName}</div>
              <div className="text-[11px] text-slate-400">{role}</div>
            </div>
            <button onClick={logout} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100">
              Logout
            </button>
          </div>
        </header>

        {/* Mobile nav */}
        <div className="flex gap-2 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 md:hidden">
          {items.map((it) => (
            <Link
              key={it.href}
              href={it.href}
              className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${
                pathname.startsWith(it.href) ? 'bg-primary text-navy' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {it.icon} {it.label}
            </Link>
          ))}
        </div>

        <main className="flex-1 p-4 sm:p-5 lg:p-6">{children}</main>
      </div>
    </div>
  );
}