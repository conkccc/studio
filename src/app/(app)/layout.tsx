import { AppShell } from '@/components/layout/AppShell';
import { SidebarProvider } from '@/components/ui/sidebar';
import { getAuthenticatedUser, getVerifiedSession } from '@/lib/auth/session';
import { ServerSessionSeed } from '@/features/auth/ServerSessionSeed';
import { redirect } from 'next/navigation';

const isoDate = (value: unknown) => {
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString();
};

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [user, session] = await Promise.all([getAuthenticatedUser(), getVerifiedSession()]);
  if (!user || !session || user.role === 'none') redirect('/login');
  const seed = {
    profile: { id: user.id, name: user.name ?? null, email: user.email ?? null, role: user.role,
      ...(user.friendGroupIds ? { friendGroupIds: user.friendGroupIds } : {}), createdAt: isoDate(user.createdAt) },
    issuedAtMs: session.issuedAtMs,
  };
  return (
    <SidebarProvider>
      <ServerSessionSeed seed={seed} />
      <AppShell>{children}</AppShell>
    </SidebarProvider>
  );
}
