import { GuestSessionProvider } from './session';
import { Header } from './header';

export default async function TenantLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  return (
    <GuestSessionProvider tenantSlug={tenant}>
      <Header />
      {children}
    </GuestSessionProvider>
  );
}
