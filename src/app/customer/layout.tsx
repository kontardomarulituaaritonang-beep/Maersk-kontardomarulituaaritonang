import { redirect } from 'next/navigation';
import { currentSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import AppShell from '@/components/AppShell';

export default async function CustomerLayout({ children }: { children: React.ReactNode }) {
  const user = currentSession();
  if (!user) redirect('/');
  if (user.role !== 'CUSTOMER') redirect('/admin');

  const dbUser = await prisma.user.findUnique({ where: { id: user.id } });

  const items = [
    { href: '/customer/dashboard', label: 'Dashboard', icon: '📦' },
    { href: '/customer/shipments', label: 'My Shipments', icon: '🚢' },
    { href: '/customer/notifications', label: 'Notifications', icon: '🔔' },
  ];

  return (
    <AppShell items={items} role="CUSTOMER" userName={dbUser?.name ?? user.name}>
      {children}
    </AppShell>
  );
}