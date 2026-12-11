'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  createFareModifier,
  createFareRule,
  createPromoCode,
  deleteFareModifier,
  listFareModifiers,
  listFareRules,
  listPromoCodes,
  listRoutes,
  updateFareModifier,
  type FareModifier,
  type FareRule,
  type PromoCode,
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const fareRuleSchema = z.object({
  routeId: z.string().min(1, 'Pick a route'),
  baseFare: z.coerce.number().min(0, 'Required'),
  perKm: z.coerce.number().min(0).optional(),
});
type FareRuleForm = z.infer<typeof fareRuleSchema>;

const promoSchema = z.object({
  code: z.string().min(2, 'Required'),
  discountPercent: z.coerce.number().min(0).max(100).optional(),
  maxRedemptions: z.coerce.number().int().min(1).optional(),
  routeId: z.string().optional(),
});
type PromoForm = z.infer<typeof promoSchema>;

function fareRuleColumns(routeName: (id: string) => string): ColumnDef<FareRule>[] {
  return [
    { id: 'route', header: 'Route', cell: ({ row }) => routeName(row.original.routeId) },
    { id: 'baseFare', header: 'Base fare', cell: ({ row }) => (row.original.baseFareCents / 100).toFixed(2) },
    { id: 'perKm', header: 'Per km', cell: ({ row }) => (row.original.perKmCents / 100).toFixed(2) },
    {
      accessorKey: 'active',
      header: 'Status',
      cell: ({ row }) => <Badge variant={row.original.active ? 'default' : 'secondary'}>{row.original.active ? 'Active' : 'Inactive'}</Badge>,
    },
  ];
}

function promoColumns(routeName: (id: string | null) => string): ColumnDef<PromoCode>[] {
  return [
    { accessorKey: 'code', header: 'Code' },
    { id: 'route', header: 'Destination', cell: ({ row }) => routeName(row.original.routeId) },
    { id: 'discount', header: 'Discount', cell: ({ row }) => `${row.original.discountBps / 100}%` },
    {
      id: 'redemptions',
      header: 'Used',
      cell: ({ row }) => `${row.original.redemptionCount}${row.original.maxRedemptions ? ` / ${row.original.maxRedemptions}` : ''}`,
    },
    {
      accessorKey: 'active',
      header: 'Status',
      cell: ({ row }) => <Badge variant={row.original.active ? 'default' : 'secondary'}>{row.original.active ? 'Active' : 'Inactive'}</Badge>,
    },
  ];
}

function AddFareRuleDialog({ routes }: { routes: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<z.input<typeof fareRuleSchema>, unknown, FareRuleForm>({
    resolver: zodResolver(fareRuleSchema),
    defaultValues: { routeId: '', baseFare: 100, perKm: 1 },
  });

  const mutation = useMutation({
    mutationFn: (values: FareRuleForm) =>
      createFareRule({
        routeId: values.routeId,
        baseFareCents: Math.round(values.baseFare * 100),
        perKmCents: values.perKm !== undefined ? Math.round(values.perKm * 100) : undefined,
      }),
    onSuccess: () => {
      toast.success('Fare rule saved');
      queryClient.invalidateQueries({ queryKey: ['fare-rules'] });
      form.reset();
      setOpen(false);
    },
    onError: () => toast.error('Could not save fare rule'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm"><Plus />Add fare rule</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add fare rule</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Route</Label>
            <Select value={form.watch('routeId')} onValueChange={(v) => form.setValue('routeId', v ?? '')}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select a route" />
              </SelectTrigger>
              <SelectContent>
                {routes.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {form.formState.errors.routeId && <p className="text-xs text-destructive">{form.formState.errors.routeId.message}</p>}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="baseFare">Base fare (ETB)</Label>
              <Input id="baseFare" type="number" min={0} step="0.01" {...form.register('baseFare')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="perKm">Per km (ETB)</Label>
              <Input id="perKm" type="number" min={0} step="0.01" {...form.register('perKm')} />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Save fare rule
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AddPromoDialog({ routes }: { routes: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<z.input<typeof promoSchema>, unknown, PromoForm>({
    resolver: zodResolver(promoSchema),
    defaultValues: { code: '', discountPercent: 10, routeId: '' },
  });

  const mutation = useMutation({
    mutationFn: (values: PromoForm) =>
      createPromoCode({
        code: values.code.toUpperCase(),
        discountBps: values.discountPercent !== undefined ? Math.round(values.discountPercent * 100) : undefined,
        maxRedemptions: values.maxRedemptions,
        routeId: values.routeId || undefined,
      }),
    onSuccess: () => {
      toast.success('Promo code created');
      queryClient.invalidateQueries({ queryKey: ['promo-codes'] });
      form.reset();
      setOpen(false);
    },
    onError: () => toast.error('Could not create promo code'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm"><Plus />Create promo</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create promo code</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="code">Code</Label>
            <Input id="code" className="uppercase" {...form.register('code')} />
            {form.formState.errors.code && <p className="text-xs text-destructive">{form.formState.errors.code.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Destination (optional)</Label>
            <Select value={form.watch('routeId')} onValueChange={(v) => form.setValue('routeId', v ?? '')}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="All routes" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">All routes</SelectItem>
                {routes.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Leave as "All routes" for a tenant-wide code, or scope it to one destination.</p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="discountPercent">Discount (%)</Label>
              <Input id="discountPercent" type="number" min={0} max={100} {...form.register('discountPercent')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="maxRedemptions">Max uses (optional)</Label>
              <Input id="maxRedemptions" type="number" min={1} {...form.register('maxRedemptions')} />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Create promo
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const DOW_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const fareModifierSchema = z
  .object({
    routeId: z.string(),
    kind: z.enum(['DATE_RANGE', 'DAYS_OF_WEEK']),
    daysOfWeek: z.array(z.number()).optional(),
    validFrom: z.string().optional(),
    validTo: z.string().optional(),
    percent: z.coerce.number(),
  })
  .refine((v) => v.kind !== 'DAYS_OF_WEEK' || (v.daysOfWeek && v.daysOfWeek.length > 0), {
    message: 'Pick at least one day',
    path: ['daysOfWeek'],
  })
  .refine((v) => v.kind !== 'DATE_RANGE' || (!!v.validFrom && !!v.validTo), {
    message: 'Pick a start and end date',
    path: ['validFrom'],
  });
type FareModifierForm = z.infer<typeof fareModifierSchema>;

function modifierColumns(routeName: (id: string | null) => string, onToggleActive: (m: FareModifier) => void, onDelete: (id: string) => void): ColumnDef<FareModifier>[] {
  return [
    { id: 'route', header: 'Route', cell: ({ row }) => routeName(row.original.routeId) },
    { accessorKey: 'kind', header: 'Kind', cell: ({ row }) => (row.original.kind === 'DAYS_OF_WEEK' ? 'Day of week' : 'Date range') },
    {
      id: 'schedule',
      header: 'Schedule',
      cell: ({ row }) =>
        row.original.kind === 'DAYS_OF_WEEK'
          ? row.original.daysOfWeek.map((d) => DOW_LABELS[d]).join(', ')
          : `${row.original.validFrom?.slice(0, 10) ?? '?'} → ${row.original.validTo?.slice(0, 10) ?? '?'}`,
    },
    {
      id: 'multiplier',
      header: 'Adjustment',
      cell: ({ row }) => {
        const pct = (row.original.multiplierBps - 10000) / 100;
        return <span className={pct >= 0 ? 'text-foreground' : 'text-destructive'}>{pct >= 0 ? `+${pct}%` : `${pct}%`}</span>;
      },
    },
    {
      accessorKey: 'active',
      header: 'Status',
      cell: ({ row }) => (
        <Badge
          variant={row.original.active ? 'default' : 'secondary'}
          className="cursor-pointer"
          onClick={() => onToggleActive(row.original)}
        >
          {row.original.active ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <Button variant="ghost" size="icon-sm" onClick={() => onDelete(row.original.id)}>
          <Trash2 />
        </Button>
      ),
    },
  ];
}

function AddFareModifierDialog({ routes }: { routes: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<z.input<typeof fareModifierSchema>, unknown, FareModifierForm>({
    resolver: zodResolver(fareModifierSchema),
    defaultValues: { routeId: '', kind: 'DAYS_OF_WEEK', daysOfWeek: [0, 6], percent: 20 },
  });
  const kind = form.watch('kind');
  const selectedDays = form.watch('daysOfWeek') ?? [];

  const mutation = useMutation({
    mutationFn: (values: FareModifierForm) =>
      createFareModifier({
        routeId: values.routeId || undefined,
        kind: values.kind,
        daysOfWeek: values.kind === 'DAYS_OF_WEEK' ? values.daysOfWeek : undefined,
        validFrom: values.kind === 'DATE_RANGE' ? values.validFrom : undefined,
        validTo: values.kind === 'DATE_RANGE' ? values.validTo : undefined,
        multiplierBps: 10000 + Math.round(values.percent * 100),
      }),
    onSuccess: () => {
      toast.success('Fare modifier created');
      queryClient.invalidateQueries({ queryKey: ['fare-modifiers'] });
      form.reset();
      setOpen(false);
    },
    onError: () => toast.error('Could not create fare modifier'),
  });

  function toggleDay(day: number) {
    const next = selectedDays.includes(day) ? selectedDays.filter((d) => d !== day) : [...selectedDays, day];
    form.setValue('daysOfWeek', next);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm"><Plus />Add modifier</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add seasonal / weekend pricing</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Route</Label>
            <Select value={form.watch('routeId')} onValueChange={(v) => form.setValue('routeId', v ?? '')}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="All routes" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">All routes</SelectItem>
                {routes.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Applies on</Label>
            <Select value={kind} onValueChange={(v) => v && form.setValue('kind', v as FareModifierForm['kind'])}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="DAYS_OF_WEEK">Specific days of the week</SelectItem>
                <SelectItem value="DATE_RANGE">A date range (season/holiday)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {kind === 'DAYS_OF_WEEK' ? (
            <div className="space-y-1.5">
              <Label>Days</Label>
              <div className="flex flex-wrap gap-3">
                {DOW_LABELS.map((label, day) => (
                  <label key={day} className="flex items-center gap-1.5 text-sm">
                    <Checkbox checked={selectedDays.includes(day)} onCheckedChange={() => toggleDay(day)} />
                    {label}
                  </label>
                ))}
              </div>
              {form.formState.errors.daysOfWeek && <p className="text-xs text-destructive">{form.formState.errors.daysOfWeek.message}</p>}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="validFrom">From</Label>
                <Input id="validFrom" type="date" {...form.register('validFrom')} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="validTo">To</Label>
                <Input id="validTo" type="date" {...form.register('validTo')} />
              </div>
              {form.formState.errors.validFrom && (
                <p className="col-span-2 text-xs text-destructive">{form.formState.errors.validFrom.message}</p>
              )}
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="percent">Price adjustment (%)</Label>
            <Input id="percent" type="number" step="1" {...form.register('percent')} />
            <p className="text-xs text-muted-foreground">Positive surcharges (e.g. 20 for weekends), negative for a discount.</p>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Add modifier
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FareModifiersTab({ routes }: { routes: { id: string; name: string }[] }) {
  const queryClient = useQueryClient();
  const modifiers = useQuery({ queryKey: ['fare-modifiers'], queryFn: listFareModifiers });
  const routeName = (id: string | null) => (id ? routes.find((r) => r.id === id)?.name ?? id.slice(0, 8) : 'All routes');

  const toggleMutation = useMutation({
    mutationFn: (m: FareModifier) => updateFareModifier(m.id, { active: !m.active }),
    onSuccess: () => {
      toast.success('Updated');
      queryClient.invalidateQueries({ queryKey: ['fare-modifiers'] });
    },
    onError: () => toast.error('Could not update modifier'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteFareModifier(id),
    onSuccess: () => {
      toast.success('Modifier deleted');
      queryClient.invalidateQueries({ queryKey: ['fare-modifiers'] });
    },
    onError: () => toast.error('Could not delete modifier'),
  });

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <AddFareModifierDialog routes={routes} />
      </div>
      <DataTable
        columns={modifierColumns(routeName, toggleMutation.mutate, deleteMutation.mutate)}
        data={modifiers.data ?? []}
        isLoading={modifiers.isLoading}
        emptyMessage="No seasonal or weekend pricing yet."
      />
    </div>
  );
}

export default function PricingPage() {
  const routes = useQuery({ queryKey: ['routes'], queryFn: listRoutes });
  const fareRules = useQuery({ queryKey: ['fare-rules'], queryFn: listFareRules });
  const promoCodes = useQuery({ queryKey: ['promo-codes'], queryFn: () => listPromoCodes() });

  const routeName = (id: string | null) => (id ? routes.data?.find((r) => r.id === id)?.name ?? id.slice(0, 8) : 'All routes');

  return (
    <div className="space-y-6">
      <PageHeader title="Pricing" description="Fare rules and promo codes." />

      <Tabs defaultValue="fare-rules">
        <TabsList>
          <TabsTrigger value="fare-rules">Fare rules</TabsTrigger>
          <TabsTrigger value="promo-codes">Promo codes</TabsTrigger>
          <TabsTrigger value="fare-modifiers">Fare modifiers</TabsTrigger>
        </TabsList>

        <TabsContent value="fare-rules" className="space-y-4">
          <div className="flex justify-end">
            <AddFareRuleDialog routes={routes.data ?? []} />
          </div>
          <DataTable
            columns={fareRuleColumns(routeName)}
            data={fareRules.data ?? []}
            isLoading={fareRules.isLoading}
            emptyMessage="No fare rules yet."
          />
        </TabsContent>

        <TabsContent value="promo-codes" className="space-y-4">
          <div className="flex justify-end">
            <AddPromoDialog routes={routes.data ?? []} />
          </div>
          <DataTable
            columns={promoColumns(routeName)}
            data={promoCodes.data ?? []}
            isLoading={promoCodes.isLoading}
            emptyMessage="No promo codes yet."
          />
        </TabsContent>

        <TabsContent value="fare-modifiers">
          <FareModifiersTab routes={routes.data ?? []} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
