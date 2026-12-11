'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Building2,
  Bus,
  CircleDollarSign,
  CreditCard,
  MapPinned,
  FileWarning,
  Fingerprint,
  Gauge,
  IdCard,
  Landmark,
  LineChart,
  Loader2,
  LogOut,
  Luggage,
  Map,
  KeyRound,
  MessagesSquare,
  Package,
  QrCode,
  Receipt,
  Route,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Siren,
  Smartphone,
  Star,
  Tag,
  Ticket,
  UserPlus,
  Users,
  Users2,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { getRolePermissions, type MembershipRole, type Permission } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { NotificationListener } from '@/components/notification-listener';

const NAV = [
  { href: '/', label: 'Dashboard', icon: Gauge },
  { href: '/network', label: 'Network', icon: Map },
  { href: '/districts', label: 'Districts', icon: MapPinned },
  { href: '/fleet', label: 'Fleet', icon: Bus },
  { href: '/trips', label: 'Trips', icon: Route },
  { href: '/walk-in', label: 'Walk-in booking', icon: Wallet },
  { href: '/check-in', label: 'Check-in', icon: QrCode },
  { href: '/pricing', label: 'Pricing', icon: Tag },
  { href: '/sales', label: 'Sales', icon: Users },
  { href: '/finance', label: 'Finance', icon: CreditCard },
  { href: '/billing', label: 'Billing', icon: Receipt },
  { href: '/support', label: 'Support', icon: Ticket },
  { href: '/kyc', label: 'KYC', icon: IdCard },
  { href: '/parcels', label: 'Parcels', icon: Package },
  { href: '/add-ons', label: 'Add-ons', icon: ShoppingBag },
  { href: '/baggage', label: 'Baggage', icon: Luggage },
  { href: '/compliance', label: 'Audit log', icon: FileWarning },
  { href: '/staff', label: 'Staff', icon: Users2 },
  { href: '/permissions', label: 'Permissions', icon: KeyRound },
  { href: '/branches', label: 'Branches', icon: Building2 },
  { href: '/reports', label: 'Reports', icon: BarChart3 },
  { href: '/cancellation-policy', label: 'Cancellation policy', icon: ShieldAlert },
  { href: '/reviews', label: 'Reviews', icon: Star },
  { href: '/emergency-incidents', label: 'Emergency incidents', icon: Siren },
  { href: '/notifications', label: 'Notifications', icon: Bell },
];

const SUPER_ADMIN_NAV_ITEMS = [
  { href: '/platform', label: 'Platform', icon: ShieldCheck },
  { href: '/platform-dashboard', label: 'Platform dashboard', icon: LineChart },
  { href: '/platform/onboard-tenant', label: 'Onboard tenant', icon: UserPlus },
  { href: '/platform/users', label: 'All users', icon: Users },
  { href: '/platform/roles', label: 'Platform roles', icon: Shield },
  { href: '/platform/sessions', label: 'Sessions', icon: Smartphone },
  { href: '/platform/billing', label: 'Platform billing', icon: CircleDollarSign },
  { href: '/platform/kyc', label: 'KYC review', icon: Fingerprint },
  { href: '/platform/support', label: 'Support tickets', icon: MessagesSquare },
  { href: '/platform/transactions', label: 'Transactions', icon: Landmark },
];

/** Pathnames a tenant-less platform-only account may land on without being bounced to /platform-dashboard. */
const PLATFORM_ONLY_ALLOWED_PATHS = new Set(SUPER_ADMIN_NAV_ITEMS.map((item) => item.href));

/** Tenant-role permission (from the `RolePermission` catalog) required to see/use a NAV item.
 * Entries with no mapping here (e.g. Dashboard) are available to every tenant member regardless
 * of role. This only gates the tenant-role nav (NAV) - the platform-admin nav above is a
 * separate, unrelated concern and is never filtered by this map. */
const NAV_PERMISSIONS: Partial<Record<string, Permission>> = {
  '/network': 'MANAGE_NETWORK',
  '/districts': 'MANAGE_NETWORK',
  '/fleet': 'MANAGE_FLEET',
  '/trips': 'MANAGE_TRIPS',
  '/walk-in': 'CHECK_IN',
  '/check-in': 'CHECK_IN',
  '/pricing': 'MANAGE_PRICING',
  '/sales': 'MANAGE_SALES',
  '/finance': 'VIEW_FINANCE',
  '/billing': 'MANAGE_FINANCE',
  '/support': 'MANAGE_SUPPORT',
  '/kyc': 'MANAGE_KYC',
  '/parcels': 'MANAGE_PARCELS',
  '/add-ons': 'MANAGE_PRICING',
  '/baggage': 'CHECK_IN',
  '/compliance': 'VIEW_REPORTS',
  '/staff': 'MANAGE_STAFF',
  '/permissions': 'MANAGE_STAFF',
  '/branches': 'MANAGE_BRANCHES',
  '/reports': 'VIEW_REPORTS',
  '/cancellation-policy': 'MANAGE_FINANCE',
};

/** Longest-prefix match so nested routes (e.g. /districts/abc123) inherit their section's permission. */
function permissionForPath(pathname: string): Permission | undefined {
  let bestMatch = '';
  let result: Permission | undefined;
  for (const [href, permission] of Object.entries(NAV_PERMISSIONS)) {
    if ((pathname === href || pathname.startsWith(`${href}/`)) && href.length > bestMatch.length) {
      bestMatch = href;
      result = permission;
    }
  }
  return result;
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, ready, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (ready && !user) router.replace('/login');
  }, [ready, user, router]);

  // A tenant-less super-admin (platform-only account, no business membership) has no data
  // behind any tenant-scoped page - keep them on the platform surface instead of landing on
  // a dashboard home that would just 403 on every widget.
  const isPlatformOnly = !!user && !user.tenantId;
  useEffect(() => {
    if (isPlatformOnly && !PLATFORM_ONLY_ALLOWED_PATHS.has(pathname)) {
      router.replace('/platform-dashboard');
    }
  }, [isPlatformOnly, pathname, router]);

  // Tenant members' fine-grained permissions, keyed by their membership role. Super-admins
  // (isSuperAdmin) and tenant-less platform accounts already see/use everything, so this is
  // only fetched for ordinary tenant members - no point calling an endpoint whose result would
  // be ignored.
  const needsPermissions = !!user && !isPlatformOnly && !user.isSuperAdmin;
  const rolePermissionsQuery = useQuery({
    queryKey: ['role-permissions'],
    queryFn: getRolePermissions,
    enabled: needsPermissions,
    staleTime: 5 * 60_000,
  });
  const myPermissions = useMemo<Permission[] | null>(() => {
    if (!needsPermissions) return null;
    if (!user?.role || !rolePermissionsQuery.data) return null;
    return rolePermissionsQuery.data[user.role as MembershipRole] ?? [];
  }, [needsPermissions, user?.role, rolePermissionsQuery.data]);

  // Route guard: bounce away from a tenant-scoped page whose required permission the current
  // user's role doesn't have. Skipped until permissions have actually loaded, and for
  // super-admins/platform-only accounts (handled by the redirect above instead).
  useEffect(() => {
    if (!needsPermissions || !myPermissions) return;
    const required = permissionForPath(pathname);
    if (required && !myPermissions.includes(required)) {
      router.replace('/');
    }
  }, [needsPermissions, myPermissions, pathname, router]);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (!user) return null;

  const navItems = isPlatformOnly
    ? SUPER_ADMIN_NAV_ITEMS
    : user.isSuperAdmin
      ? [...NAV, ...SUPER_ADMIN_NAV_ITEMS]
      : NAV.filter((item) => {
          const required = NAV_PERMISSIONS[item.href];
          // While permissions are still loading, show the full tenant nav rather than flashing
          // an empty sidebar; the route guard above protects the underlying pages regardless.
          if (!required || !myPermissions) return true;
          return myPermissions.includes(required);
        });

  return (
    <div className="flex min-h-screen">
      <NotificationListener />
      <aside className="flex w-60 shrink-0 flex-col bg-sidebar p-3 text-sidebar-foreground">
        <div className="mb-4 flex items-center gap-2 px-2 py-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
            <Bus className="size-4.5" />
          </div>
          <span className="text-base font-semibold">BusOS</span>
        </div>

        <nav className="flex-1 space-y-0.5">
          {navItems.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Button
                key={item.href}
                variant="ghost"
                render={<Link href={item.href} />}
                className={cn(
                  'w-full justify-start gap-2.5 px-2.5 text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                  active && 'bg-sidebar-accent text-sidebar-accent-foreground',
                )}
              >
                <Icon className="size-4" />
                {item.label}
              </Button>
            );
          })}
        </nav>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-sidebar-accent">
                <Avatar className="size-8">
                  <AvatarFallback className="bg-sidebar-primary text-sidebar-primary-foreground text-xs">
                    {user.fullName.slice(0, 1).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{user.fullName}</p>
                  <p className="truncate text-xs text-sidebar-foreground/60">{user.role ?? 'Super admin'}</p>
                </div>
              </button>
            }
          />
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuLabel>{user.fullName}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={signOut} variant="destructive">
              <LogOut />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </aside>
      <main className="flex-1 overflow-y-auto bg-muted/20 p-8">{children}</main>
    </div>
  );
}
