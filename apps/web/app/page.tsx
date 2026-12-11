'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Bus, ChevronRight, Loader2, Search } from 'lucide-react';
import { listOperators, type Operator } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';

const LAST_TENANT_KEY = 'busos:last-tenant';

const slugSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2, 'Enter an operator code')
    .toLowerCase(),
});
type SlugForm = z.infer<typeof slugSchema>;

export default function HomePage() {
  const [checkedStorage, setCheckedStorage] = useState(false);
  const [operators, setOperators] = useState<Operator[] | null>(null);
  const [filter, setFilter] = useState('');
  const router = useRouter();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SlugForm>({ resolver: zodResolver(slugSchema), defaultValues: { slug: '' } });

  useEffect(() => {
    try {
      const last = localStorage.getItem(LAST_TENANT_KEY);
      if (last) {
        router.replace(`/${last}`);
        return;
      }
    } catch {
      // localStorage unavailable (private browsing etc.) - fall through to the picker
    }
    setCheckedStorage(true);
  }, [router]);

  useEffect(() => {
    if (!checkedStorage) return;
    listOperators()
      .then(setOperators)
      .catch(() => setOperators([]));
  }, [checkedStorage]);

  function remember(targetSlug: string) {
    try {
      localStorage.setItem(LAST_TENANT_KEY, targetSlug);
    } catch {
      // ignore - navigation still works without remembering it
    }
  }

  function onGo(values: SlugForm) {
    remember(values.slug);
    router.push(`/${values.slug}`);
  }

  if (!checkedStorage) return null;

  const filtered =
    operators?.filter((op) => op.name.toLowerCase().includes(filter.toLowerCase()) || op.slug.toLowerCase().includes(filter.toLowerCase())) ?? null;

  return (
    <main className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 -top-40 -z-10 flex justify-center">
        <div className="h-96 w-[48rem] rounded-full bg-gradient-to-br from-primary/20 via-primary/10 to-transparent blur-3xl" />
      </div>

      <div className="mx-auto max-w-3xl px-4 py-20">
        <div className="animate-fade-in-up text-center">
          <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">
            <Bus className="h-7 w-7" />
          </span>
          <h1 className="text-4xl font-bold tracking-tight text-foreground">BusOS</h1>
          <p className="mt-3 text-lg text-muted-foreground">Choose your operator to search and book a trip.</p>
        </div>

        {operators && operators.length > 3 && (
          <div className="relative mx-auto mt-10 max-w-sm animate-fade-in-up">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find an operator..." className="h-10 pl-9" />
          </div>
        )}

        {operators === null && (
          <div className="mt-16 flex justify-center text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        )}

        {filtered && filtered.length > 0 && (
          <div className="mt-10 grid animate-fade-in-up grid-cols-1 gap-3 sm:grid-cols-2">
            {filtered.map((op) => (
              <Link key={op.id} href={`/${op.slug}`} onClick={() => remember(op.slug)}>
                <Card className="group flex-row items-center gap-3 p-4 transition-all duration-150 hover:-translate-y-0.5 hover:ring-primary/40 hover:shadow-md">
                  <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-primary text-base font-bold text-primary-foreground">
                    {op.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-foreground">{op.name}</p>
                    <p className="truncate text-sm text-muted-foreground">{op.slug}</p>
                  </div>
                  <ChevronRight className="h-4 w-4 flex-shrink-0 text-muted-foreground/50 transition-colors group-hover:text-primary" />
                </Card>
              </Link>
            ))}
          </div>
        )}

        {operators !== null && filtered?.length === 0 && operators.length > 0 && (
          <p className="mt-10 text-center text-muted-foreground">No operators match &quot;{filter}&quot;.</p>
        )}

        {operators !== null && operators.length === 0 && <p className="mt-10 text-center text-muted-foreground">No operators are available yet.</p>}

        <div className="mt-14 border-t border-border pt-7 text-center">
          <p className="mb-3 text-sm text-muted-foreground">Have an operator code instead?</p>
          <form onSubmit={handleSubmit(onGo)} className="mx-auto max-w-sm">
            <div className="flex gap-2">
              <Input {...register('slug')} placeholder="e.g. smoke-rest-co" className="h-10" />
              <Button type="submit" className="h-10">
                Go
              </Button>
            </div>
            {errors.slug && <p className="mt-1.5 text-left text-sm text-destructive">{errors.slug.message}</p>}
          </form>
        </div>
      </div>
    </main>
  );
}
