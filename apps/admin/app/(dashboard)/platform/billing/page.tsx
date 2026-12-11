'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2, Plus, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import {
  ApiError,
  assignTenantSubscription,
  createBanner,
  createPlan,
  deleteBanner,
  deletePlan,
  deleteTenantCommissionOverride,
  getGlobalCommissionConfig,
  getTenantCommissionOverride,
  listAllTenants,
  listBanners,
  listPlans,
  updateBanner,
  updatePlan,
  upsertGlobalCommissionConfig,
  upsertTenantCommissionOverride,
  type Banner,
  type Plan,
  type PlatformTenant,
  type TenantSubscription,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}
function isNotFound(err: unknown) {
  return err instanceof ApiError && err.status === 404;
}
function money(cents: number, currency = 'ETB') {
  return `${(cents / 100).toFixed(2)} ${currency}`;
}

// ---- Plans ----

const planSchema = z.object({
  name: z.string().min(1, 'Required'),
  description: z.string().optional(),
  price: z.coerce.number().min(0, 'Required'),
  billingInterval: z.enum(['MONTHLY', 'ANNUAL']),
  maxBranches: z.coerce.number().int().min(0).optional(),
  maxVehicles: z.coerce.number().int().min(0).optional(),
  maxUsers: z.coerce.number().int().min(0).optional(),
});
type PlanForm = z.infer<typeof planSchema>;

function PlanDialog({ plan, trigger }: { plan?: Plan; trigger: React.ReactElement }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<z.input<typeof planSchema>, unknown, PlanForm>({
    resolver: zodResolver(planSchema),
    defaultValues: {
      name: plan?.name ?? '',
      description: plan?.description ?? '',
      price: plan ? plan.priceCents / 100 : 0,
      billingInterval: plan?.billingInterval ?? 'MONTHLY',
      maxBranches: plan?.maxBranches ?? undefined,
      maxVehicles: plan?.maxVehicles ?? undefined,
      maxUsers: plan?.maxUsers ?? undefined,
    },
  });

  const mutation = useMutation({
    mutationFn: (values: PlanForm) => {
      const payload = {
        name: values.name,
        description: values.description || undefined,
        priceCents: Math.round(values.price * 100),
        billingInterval: values.billingInterval,
        maxBranches: values.maxBranches,
        maxVehicles: values.maxVehicles,
        maxUsers: values.maxUsers,
      };
      return plan ? updatePlan(plan.id, payload) : createPlan(payload);
    },
    onSuccess: () => {
      toast.success(plan ? 'Plan updated' : 'Plan created');
      queryClient.invalidateQueries({ queryKey: ['platform-plans'] });
      setOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not save this plan')),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{plan ? 'Edit plan' : 'Create plan'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="plan-name">Name</Label>
            <Input id="plan-name" {...form.register('name')} />
            {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="plan-description">Description (optional)</Label>
            <Input id="plan-description" {...form.register('description')} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="plan-price">Price</Label>
              <Input id="plan-price" type="number" min={0} step="0.01" {...form.register('price')} />
              {form.formState.errors.price && <p className="text-xs text-destructive">{form.formState.errors.price.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Billing interval</Label>
              <Select value={form.watch('billingInterval')} onValueChange={(v) => v && form.setValue('billingInterval', v as PlanForm['billingInterval'])}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MONTHLY">Monthly</SelectItem>
                  <SelectItem value="ANNUAL">Annual</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="plan-branches">Max branches</Label>
              <Input id="plan-branches" type="number" min={0} placeholder="Unlimited" {...form.register('maxBranches')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-vehicles">Max vehicles</Label>
              <Input id="plan-vehicles" type="number" min={0} placeholder="Unlimited" {...form.register('maxVehicles')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-users">Max users</Label>
              <Input id="plan-users" type="number" min={0} placeholder="Unlimited" {...form.register('maxUsers')} />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              {plan ? 'Save changes' : 'Create plan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeletePlanButton({ plan }: { plan: Plan }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => deletePlan(plan.id),
    onSuccess: () => {
      toast.success('Plan deleted');
      queryClient.invalidateQueries({ queryKey: ['platform-plans'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not delete this plan')),
  });

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="outline" size="sm">Delete</Button>} />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete &ldquo;{plan.name}&rdquo;?</AlertDialogTitle>
          <AlertDialogDescription>This cannot be undone. Plans with active tenant subscriptions can&apos;t be deleted.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel render={<Button variant="outline" />}>Cancel</AlertDialogCancel>
          <AlertDialogAction render={<Button variant="destructive" onClick={() => mutation.mutate()} />}>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function PlansTab() {
  const plans = useQuery({ queryKey: ['platform-plans'], queryFn: listPlans });

  const columns: ColumnDef<Plan>[] = [
    { accessorKey: 'name', header: 'Name' },
    { id: 'price', header: 'Price', cell: ({ row }) => `${money(row.original.priceCents, row.original.currency)} / ${row.original.billingInterval.toLowerCase()}` },
    {
      id: 'limits',
      header: 'Limits',
      cell: ({ row }) =>
        `${row.original.maxBranches ?? '∞'} branches · ${row.original.maxVehicles ?? '∞'} vehicles · ${row.original.maxUsers ?? '∞'} users`,
    },
    {
      accessorKey: 'active',
      header: 'Status',
      cell: ({ row }) => <Badge variant={row.original.active ? 'default' : 'secondary'}>{row.original.active ? 'Active' : 'Inactive'}</Badge>,
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex gap-2">
          <PlanDialog plan={row.original} trigger={<Button size="sm" variant="outline">Edit</Button>} />
          <DeletePlanButton plan={row.original} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <PlanDialog trigger={<Button size="sm"><Plus />New plan</Button>} />
      </div>
      <DataTable columns={columns} data={plans.data ?? []} isLoading={plans.isLoading} emptyMessage="No plans yet." />
    </div>
  );
}

// ---- Subscriptions ----

function SubscriptionsTab() {
  const tenants = useQuery({ queryKey: ['platform-tenants'], queryFn: listAllTenants });
  const plans = useQuery({ queryKey: ['platform-plans'], queryFn: listPlans });
  const [tenantId, setTenantId] = useState('');
  const [planId, setPlanId] = useState('');
  const [status, setStatus] = useState<TenantSubscription['status']>('ACTIVE');
  const [result, setResult] = useState<TenantSubscription | null>(null);

  const mutation = useMutation({
    mutationFn: () => assignTenantSubscription(tenantId, { planId, status }),
    onSuccess: (data) => {
      toast.success('Subscription assigned');
      setResult(data);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not assign this plan')),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Assign a plan to a tenant</CardTitle>
        <CardDescription>Pick a tenant and a plan to set (or change) that tenant&apos;s subscription.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label>Tenant</Label>
            <Select value={tenantId || undefined} onValueChange={(v) => setTenantId(v ?? '')}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choose a tenant" />
              </SelectTrigger>
              <SelectContent>
                {tenants.data?.map((t: PlatformTenant) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name} (@{t.slug})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Plan</Label>
            <Select value={planId || undefined} onValueChange={(v) => setPlanId(v ?? '')}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choose a plan" />
              </SelectTrigger>
              <SelectContent>
                {plans.data?.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} — {money(p.priceCents, p.currency)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={status} onValueChange={(v) => v && setStatus(v as TenantSubscription['status'])}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="PAST_DUE">Past due</SelectItem>
                <SelectItem value="CANCELED">Canceled</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <Button disabled={!tenantId || !planId || mutation.isPending} onClick={() => mutation.mutate()}>
          {mutation.isPending && <Loader2 className="animate-spin" />}
          Assign subscription
        </Button>

        {result && (
          <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
            <p className="font-medium">Current assignment</p>
            <p className="text-muted-foreground">
              {result.plan.name} · {result.status} · renews {result.renewsAt ? new Date(result.renewsAt).toLocaleDateString() : '—'}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ---- Commission config ----

const commissionSchema = z.object({
  ratePercent: z.coerce.number().min(0).max(100),
  flatFeeCents: z.coerce.number().int().min(0).optional(),
});
type CommissionForm = z.infer<typeof commissionSchema>;

function CommissionForm({
  initial,
  onSubmit,
  isPending,
}: {
  initial?: { ratePercentBps: number; flatFeeCents: number };
  onSubmit: (values: { ratePercentBps: number; flatFeeCents?: number }) => void;
  isPending: boolean;
}) {
  const form = useForm<z.input<typeof commissionSchema>, unknown, CommissionForm>({
    resolver: zodResolver(commissionSchema),
    defaultValues: {
      ratePercent: initial ? initial.ratePercentBps / 100 : 0,
      flatFeeCents: initial?.flatFeeCents ?? 0,
    },
  });

  return (
    <form
      onSubmit={form.handleSubmit((v) => onSubmit({ ratePercentBps: Math.round(v.ratePercent * 100), flatFeeCents: v.flatFeeCents }))}
      className="flex flex-wrap items-end gap-3"
    >
      <div className="space-y-1.5">
        <Label>Rate (%)</Label>
        <Input type="number" min={0} max={100} step="0.01" className="w-32" {...form.register('ratePercent')} />
      </div>
      <div className="space-y-1.5">
        <Label>Flat fee (cents)</Label>
        <Input type="number" min={0} className="w-32" {...form.register('flatFeeCents')} />
      </div>
      <Button type="submit" disabled={isPending}>
        {isPending && <Loader2 className="animate-spin" />}
        Save
      </Button>
    </form>
  );
}

function GlobalCommissionCard() {
  const queryClient = useQueryClient();
  const config = useQuery({
    queryKey: ['global-commission-config'],
    queryFn: getGlobalCommissionConfig,
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: upsertGlobalCommissionConfig,
    onSuccess: () => {
      toast.success('Global commission rate saved');
      queryClient.invalidateQueries({ queryKey: ['global-commission-config'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not save the global rate')),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Global default rate</CardTitle>
        <CardDescription>Applied to every tenant unless a per-tenant override exists below.</CardDescription>
      </CardHeader>
      <CardContent>
        {config.isLoading ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        ) : config.isError && !isNotFound(config.error) ? (
          <p className="text-sm text-destructive">{errorMessage(config.error, 'Could not load the global rate')}</p>
        ) : (
          <>
            {isNotFound(config.error) && <p className="mb-3 text-sm text-muted-foreground">No global default set yet - set one below.</p>}
            <CommissionForm initial={config.data} onSubmit={(v) => mutation.mutate(v)} isPending={mutation.isPending} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function TenantCommissionOverrideCard() {
  const tenants = useQuery({ queryKey: ['platform-tenants'], queryFn: listAllTenants });
  const [tenantId, setTenantId] = useState('');
  const queryClient = useQueryClient();

  const override = useQuery({
    queryKey: ['tenant-commission-override', tenantId],
    queryFn: () => getTenantCommissionOverride(tenantId),
    enabled: !!tenantId,
    retry: false,
  });

  const upsert = useMutation({
    mutationFn: (values: { ratePercentBps: number; flatFeeCents?: number }) => upsertTenantCommissionOverride(tenantId, values),
    onSuccess: () => {
      toast.success('Tenant override saved');
      queryClient.invalidateQueries({ queryKey: ['tenant-commission-override', tenantId] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not save this override')),
  });

  const remove = useMutation({
    mutationFn: () => deleteTenantCommissionOverride(tenantId),
    onSuccess: () => {
      toast.success('Override removed - this tenant now uses the global default');
      queryClient.invalidateQueries({ queryKey: ['tenant-commission-override', tenantId] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not remove this override')),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Per-tenant override</CardTitle>
        <CardDescription>Pick a tenant to view or set a commission rate that overrides the global default for them only.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="max-w-xs space-y-1.5">
          <Label>Tenant</Label>
          <Select value={tenantId || undefined} onValueChange={(v) => setTenantId(v ?? '')}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Choose a tenant" />
            </SelectTrigger>
            <SelectContent>
              {tenants.data?.map((t: PlatformTenant) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name} (@{t.slug})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {tenantId &&
          (override.isLoading ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          ) : (
            <>
              {isNotFound(override.error) && (
                <p className="text-sm text-muted-foreground">No override for this tenant - it uses the global default.</p>
              )}
              <CommissionForm initial={override.data} onSubmit={(v) => upsert.mutate(v)} isPending={upsert.isPending} />
              {override.data && (
                <AlertDialog>
                  <AlertDialogTrigger render={<Button variant="outline" size="sm">Remove override</Button>} />
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Remove this tenant&apos;s override?</AlertDialogTitle>
                      <AlertDialogDescription>They&apos;ll fall back to the global default rate.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel render={<Button variant="outline" />}>Cancel</AlertDialogCancel>
                      <AlertDialogAction render={<Button variant="destructive" onClick={() => remove.mutate()} />}>Remove</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </>
          ))}
      </CardContent>
    </Card>
  );
}

function CommissionTab() {
  return (
    <div className="space-y-6">
      <GlobalCommissionCard />
      <TenantCommissionOverrideCard />
    </div>
  );
}

// ---- Banners ----

const bannerSchema = z.object({
  title: z.string().min(1, 'Required'),
  imageUrl: z.string().optional(),
  linkUrl: z.string().optional(),
  audience: z.enum(['PLATFORM', 'TENANT']),
  active: z.boolean().optional(),
  startAt: z.string().optional(),
  endAt: z.string().optional(),
});
type BannerForm = z.infer<typeof bannerSchema>;

function BannerDialog({ banner, trigger }: { banner?: Banner; trigger: React.ReactElement }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<z.input<typeof bannerSchema>, unknown, BannerForm>({
    resolver: zodResolver(bannerSchema),
    defaultValues: {
      title: banner?.title ?? '',
      imageUrl: banner?.imageUrl ?? '',
      linkUrl: banner?.linkUrl ?? '',
      audience: banner?.audience ?? 'PLATFORM',
      active: banner?.active ?? true,
      startAt: banner?.startAt ? banner.startAt.slice(0, 10) : '',
      endAt: banner?.endAt ? banner.endAt.slice(0, 10) : '',
    },
  });

  const mutation = useMutation({
    mutationFn: (values: BannerForm) => {
      const payload = {
        title: values.title,
        imageUrl: values.imageUrl || undefined,
        linkUrl: values.linkUrl || undefined,
        audience: values.audience,
        active: values.active,
        startAt: values.startAt || undefined,
        endAt: values.endAt || undefined,
      };
      return banner ? updateBanner(banner.id, payload) : createBanner(payload);
    },
    onSuccess: () => {
      toast.success(banner ? 'Banner updated' : 'Banner created');
      queryClient.invalidateQueries({ queryKey: ['platform-banners'] });
      setOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not save this banner')),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{banner ? 'Edit banner' : 'Create banner'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="banner-title">Title</Label>
            <Input id="banner-title" {...form.register('title')} />
            {form.formState.errors.title && <p className="text-xs text-destructive">{form.formState.errors.title.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="banner-image">Image URL (optional)</Label>
            <Input id="banner-image" {...form.register('imageUrl')} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="banner-link">Link URL (optional)</Label>
            <Input id="banner-link" {...form.register('linkUrl')} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Audience</Label>
              <Select value={form.watch('audience')} onValueChange={(v) => v && form.setValue('audience', v as BannerForm['audience'])}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PLATFORM">Platform</SelectItem>
                  <SelectItem value="TENANT">Tenant</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end gap-2 pb-2">
              <Checkbox id="banner-active" checked={form.watch('active')} onCheckedChange={(c) => form.setValue('active', c === true)} />
              <Label htmlFor="banner-active">Active</Label>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="banner-start">Starts (optional)</Label>
              <Input id="banner-start" type="date" {...form.register('startAt')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="banner-end">Ends (optional)</Label>
              <Input id="banner-end" type="date" {...form.register('endAt')} />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              {banner ? 'Save changes' : 'Create banner'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteBannerButton({ banner }: { banner: Banner }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => deleteBanner(banner.id),
    onSuccess: () => {
      toast.success('Banner deleted');
      queryClient.invalidateQueries({ queryKey: ['platform-banners'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not delete this banner')),
  });

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="outline" size="sm">Delete</Button>} />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete &ldquo;{banner.title}&rdquo;?</AlertDialogTitle>
          <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel render={<Button variant="outline" />}>Cancel</AlertDialogCancel>
          <AlertDialogAction render={<Button variant="destructive" onClick={() => mutation.mutate()} />}>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function BannersTab() {
  const banners = useQuery({ queryKey: ['platform-banners'], queryFn: listBanners });

  const columns: ColumnDef<Banner>[] = [
    { accessorKey: 'title', header: 'Title' },
    { accessorKey: 'audience', header: 'Audience', cell: ({ row }) => <Badge variant="outline">{row.original.audience}</Badge> },
    {
      id: 'window',
      header: 'Window',
      cell: ({ row }) =>
        `${row.original.startAt ? new Date(row.original.startAt).toLocaleDateString() : 'always'} → ${row.original.endAt ? new Date(row.original.endAt).toLocaleDateString() : 'forever'}`,
    },
    {
      accessorKey: 'active',
      header: 'Status',
      cell: ({ row }) => <Badge variant={row.original.active ? 'default' : 'secondary'}>{row.original.active ? 'Active' : 'Inactive'}</Badge>,
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex gap-2">
          <BannerDialog banner={row.original} trigger={<Button size="sm" variant="outline">Edit</Button>} />
          <DeleteBannerButton banner={row.original} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <BannerDialog trigger={<Button size="sm"><Plus />New banner</Button>} />
      </div>
      <DataTable columns={columns} data={banners.data ?? []} isLoading={banners.isLoading} emptyMessage="No banners yet." />
    </div>
  );
}

// ---- Page ----

export default function PlatformBillingPage() {
  const { user } = useAuth();

  if (!user?.isSuperAdmin) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-2 text-center text-muted-foreground">
        <ShieldAlert className="size-8" />
        <p className="font-medium text-foreground">You don&apos;t have access to this page</p>
        <p className="text-sm">Billing and packaging management is restricted to BusOS platform administrators.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Platform billing" description="Plans, tenant subscriptions, commission configuration, and in-app banners." />

      <Tabs defaultValue="plans">
        <TabsList>
          <TabsTrigger value="plans">Plans</TabsTrigger>
          <TabsTrigger value="subscriptions">Subscriptions</TabsTrigger>
          <TabsTrigger value="commission">Commission</TabsTrigger>
          <TabsTrigger value="banners">Banners</TabsTrigger>
        </TabsList>
        <TabsContent value="plans">
          <PlansTab />
        </TabsContent>
        <TabsContent value="subscriptions">
          <SubscriptionsTab />
        </TabsContent>
        <TabsContent value="commission">
          <CommissionTab />
        </TabsContent>
        <TabsContent value="banners">
          <BannersTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
