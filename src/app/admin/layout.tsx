import { redirect } from 'next/navigation';
import { currentSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import AppShell from '@/components/AppShell';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = currentSession();
  if (!user) redirect('/');
  if (user.role !== 'ADMIN') redirect('/customer');

  const dbUser = await prisma.user.findUnique({ where: { id: user.id } });

  const items = [
    { href: '/admin/dashboard', label: 'Dashboard', icon: '📊' },
    { href: '/admin/shipments', label: 'Shipments', icon: '🚢' },
    { href: '/admin/notifications', label: 'Notifications', icon: '🔔' },
    { href: '/admin/model', label: 'Model Evaluation', icon: '🤖' },
  ];

  return (
    <AppShell items={items} role="ADMIN" userName={dbUser?.name ?? user.name}>
      {children}
    </AppShell>
  );
}