'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { ChevronLeft, ChevronRight, Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  EMERGENCY_INCIDENT_CATEGORIES,
  EMERGENCY_INCIDENT_SEVERITIES,
  EMERGENCY_INCIDENT_STATUSES,
  acknowledgeEmergencyIncident,
  createEmergencyIncident,
  listEmergencyIncidents,
  resolveEmergencyIncident,
  type EmergencyIncident,
  type EmergencyIncidentCategory,
  type EmergencyIncidentSeverity,
  type EmergencyIncidentStatus,
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

const PAGE_SIZE = 20;
const ALL = '__all__';

const SEVERITY_BADGE: Record<EmergencyIncidentSeverity, { variant: 'default' | 'secondary' | 'destructive' | 'outline'; className?: string }> = {
  CRITICAL: { variant: 'destructive' },
  HIGH: { variant: 'outline', className: 'border-orange-500/40 bg-orange-500/10 text-orange-600 dark:text-orange-400' },
  MEDIUM: { variant: 'secondary' },
  LOW: { variant: 'outline' },
};

function SeverityBadge({ severity }: { severity: EmergencyIncidentSeverity }) {
  const tone = SEVERITY_BADGE[severity];
  return (
    <Badge variant={tone.variant} className={tone.className}>
      {severity}
    </Badge>
  );
}

const createSchema = z.object({
  tripId: z.string().optional(),
  vehicleId: z.string().optional(),
  severity: z.enum(EMERGENCY_INCIDENT_SEVERITIES),
  category: z.enum(EMERGENCY_INCIDENT_CATEGORIES).optional(),
  description: z.string().min(1, 'Required'),
  location: z.string().optional(),
});
type CreateForm = z.infer<typeof createSchema>;

function CreateIncidentDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { tripId: '', vehicleId: '', severity: 'MEDIUM', category: undefined, description: '', location: '' },
  });

  const mutation = useMutation({
    mutationFn: (values: CreateForm) =>
      createEmergencyIncident({
        tripId: values.tripId || undefined,
        vehicleId: values.vehicleId || undefined,
        severity: values.severity,
        category: values.category,
        description: values.description,
        location: values.location || undefined,
      }),
    onSuccess: () => {
      toast.success('Incident logged');
      queryClient.invalidateQueries({ queryKey: ['emergency-incidents'] });
      form.reset();
      setOpen(false);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not log incident'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm">
            <Plus />
            Log incident
          </Button>
        }
      />
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Log emergency incident</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="inc-trip">Trip ID (optional)</Label>
              <Input id="inc-trip" {...form.register('tripId')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inc-vehicle">Vehicle ID (optional)</Label>
              <Input id="inc-vehicle" {...form.register('vehicleId')} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Severity</Label>
              <Select value={form.watch('severity')} onValueChange={(v) => form.setValue('severity', (v ?? 'MEDIUM') as EmergencyIncidentSeverity)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EMERGENCY_INCIDENT_SEVERITIES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select
                value={form.watch('category') ?? ''}
                onValueChange={(v) => form.setValue('category', (v || undefined) as EmergencyIncidentCategory | undefined)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Other" />
                </SelectTrigger>
                <SelectContent>
                  {EMERGENCY_INCIDENT_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="inc-description">Description</Label>
            <Textarea id="inc-description" {...form.register('description')} />
            {form.formState.errors.description && <p className="text-xs text-destructive">{form.formState.errors.description.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="inc-location">Location (optional)</Label>
            <Input id="inc-location" placeholder="e.g. Addis Ababa, Megenagna ring road" {...form.register('location')} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Log incident
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const resolveSchema = z.object({ resolutionNotes: z.string().min(1, 'Required') });
type ResolveForm = z.infer<typeof resolveSchema>;

function ResolveDialog({ incident }: { incident: EmergencyIncident }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<ResolveForm>({ resolver: zodResolver(resolveSchema), defaultValues: { resolutionNotes: '' } });

  const mutation = useMutation({
    mutationFn: (values: ResolveForm) => resolveEmergencyIncident(incident.id, values.resolutionNotes),
    onSuccess: () => {
      toast.success('Incident resolved');
      queryClient.invalidateQueries({ queryKey: ['emergency-incidents'] });
      form.reset();
      setOpen(false);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not resolve incident'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm">Resolve</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Resolve incident</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="resolve-notes">Resolution notes</Label>
            <Textarea id="resolve-notes" {...form.register('resolutionNotes')} />
            {form.formState.errors.resolutionNotes && (
              <p className="text-xs text-destructive">{form.formState.errors.resolutionNotes.message}</p>
            )}
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Resolve
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ActionsCell({ incident }: { incident: EmergencyIncident }) {
  const queryClient = useQueryClient();
  const ackMutation = useMutation({
    mutationFn: () => acknowledgeEmergencyIncident(incident.id),
    onSuccess: () => {
      toast.success('Incident acknowledged');
      queryClient.invalidateQueries({ queryKey: ['emergency-incidents'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not acknowledge incident'),
  });

  if (incident.status === 'RESOLVED') return <span className="text-sm text-muted-foreground">—</span>;

  return (
    <div className="flex items-center gap-2">
      {incident.status === 'REPORTED' && (
        <Button variant="outline" size="sm" disabled={ackMutation.isPending} onClick={() => ackMutation.mutate()}>
          {ackMutation.isPending && <Loader2 className="animate-spin" />}
          Acknowledge
        </Button>
      )}
      <ResolveDialog incident={incident} />
    </div>
  );
}

export default function EmergencyIncidentsPage() {
  const [status, setStatus] = useState<EmergencyIncidentStatus | ''>('');
  const [severity, setSeverity] = useState<EmergencyIncidentSeverity | ''>('');
  const [category, setCategory] = useState<EmergencyIncidentCategory | ''>('');
  const [tripId, setTripId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const filters = {
    status: status || undefined,
    severity: severity || undefined,
    category: category || undefined,
    tripId: tripId.trim() || undefined,
    dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
    dateTo: dateTo ? new Date(dateTo).toISOString() : undefined,
  };

  const incidents = useQuery({
    queryKey: ['emergency-incidents', filters],
    queryFn: () => listEmergencyIncidents(filters),
  });

  // The list endpoint returns every matching incident (capped at 200, no server-side paging -
  // see EmergencyIncidentService.list), so pagination here is done client-side over that set.
  const allItems = incidents.data ?? [];
  const totalPages = Math.max(1, Math.ceil(allItems.length / PAGE_SIZE));
  const pageItems = useMemo(() => allItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [allItems, page]);

  const columns: ColumnDef<EmergencyIncident>[] = [
    { id: 'severity', header: 'Severity', cell: ({ row }) => <SeverityBadge severity={row.original.severity} /> },
    { accessorKey: 'category', header: 'Category' },
    { accessorKey: 'description', header: 'Description', cell: ({ row }) => <span className="line-clamp-2 max-w-xs">{row.original.description}</span> },
    {
      id: 'trip',
      header: 'Trip / Vehicle',
      cell: ({ row }) => row.original.tripId?.slice(0, 8) ?? row.original.vehicleId?.slice(0, 8) ?? '—',
    },
    { accessorKey: 'reporterType', header: 'Reported by' },
    { accessorKey: 'status', header: 'Status' },
    { accessorKey: 'createdAt', header: 'Reported at', cell: ({ row }) => new Date(row.original.createdAt).toLocaleString() },
    { id: 'actions', header: 'Actions', cell: ({ row }) => <ActionsCell incident={row.original} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Emergency incidents"
        description="Incident/SOS reports tied to trips and vehicles, with acknowledge/resolve tracking."
        action={<CreateIncidentDialog />}
      />

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label>Status</Label>
          <Select
            value={status || ALL}
            onValueChange={(v) => {
              setStatus(!v || v === ALL ? '' : (v as EmergencyIncidentStatus));
              setPage(1);
            }}
          >
            <SelectTrigger className="w-40">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All statuses</SelectItem>
              {EMERGENCY_INCIDENT_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Severity</Label>
          <Select
            value={severity || ALL}
            onValueChange={(v) => {
              setSeverity(!v || v === ALL ? '' : (v as EmergencyIncidentSeverity));
              setPage(1);
            }}
          >
            <SelectTrigger className="w-36">
              <SelectValue placeholder="All severities" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All severities</SelectItem>
              {EMERGENCY_INCIDENT_SEVERITIES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Category</Label>
          <Select
            value={category || ALL}
            onValueChange={(v) => {
              setCategory(!v || v === ALL ? '' : (v as EmergencyIncidentCategory));
              setPage(1);
            }}
          >
            <SelectTrigger className="w-44">
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All categories</SelectItem>
              {EMERGENCY_INCIDENT_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filter-trip">Trip ID</Label>
          <Input
            id="filter-trip"
            value={tripId}
            onChange={(e) => {
              setTripId(e.target.value);
              setPage(1);
            }}
            className="w-48"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filter-from">From</Label>
          <Input
            id="filter-from"
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filter-to">To</Label>
          <Input
            id="filter-to"
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      <DataTable columns={columns} data={pageItems} isLoading={incidents.isLoading} emptyMessage="No incidents match these filters." />

      {allItems.length > 0 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Page {page} of {totalPages} · {allItems.length} total
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <ChevronLeft /> Prev
            </Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next <ChevronRight />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
