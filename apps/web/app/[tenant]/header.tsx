'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Bus } from 'lucide-react';
import { useGuestSession } from './session';
import { Button } from '@/components/ui/button';

const LAST_TENANT_KEY = 'busos:last-tenant';

export function Header() {
  const { tenant } = useParams<{ tenant: string }>();
  const { tenant: tenantInfo } = useGuestSession();
  const router = useRouter();

  function switchOperator() {
    try {
      localStorage.removeItem(LAST_TENANT_KEY);
    } catch {
      // ignore
    }
    router.push('/');
  }

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href={`/${tenant}`} className="group flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm transition-transform group-hover:scale-105">
            <Bus className="h-5 w-5" />
          </span>
          <span className="font-semibold tracking-tight text-foreground">{tenantInfo.name}</span>
        </Link>
        <nav className="flex items-center gap-1 text-sm sm:gap-2">
          <Button variant="ghost" size="sm" render={<Link href={`/${tenant}`}>Search</Link>} />
          <Button variant="ghost" size="sm" className="hidden sm:inline-flex" render={<a href="#deals">Deals</a>} />
          <Button variant="ghost" size="sm" className="hidden sm:inline-flex" render={<a href="#routes">Routes</a>} />
          <Button variant="outline" size="sm" onClick={switchOperator}>
            Switch operator
          </Button>
        </nav>
      </div>
    </header>
  );
}
