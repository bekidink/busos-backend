'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { Eye, Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  createAgent,
  createBroker,
  deactivateAgent,
  deactivateBroker,
  getAgentLedger,
  listAgents,
  listBranches,
  listBrokers,
  reactivateAgent,
  reactivateBroker,
  type Agent,
  type Broker,
  type Ledger,
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

function money(cents: number) {
  return (cents / 100).toFixed(2);
}

const NO_BRANCH = '__none__';

function useBranchName() {
  const branches = useQuery({ queryKey: ['branches'], queryFn: listBranches });
  return (branchId?: string | null) => {
    if (!branchId) return '—';
    return branches.data?.find((b) => b.id === branchId)?.name ?? '—';
  };
}

function BranchSelect({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const branches = useQuery({ queryKey: ['branches'], queryFn: listBranches });
  return (
    <Select value={value ?? NO_BRANCH} onValueChange={(v) => onChange(!v || v === NO_BRANCH ? undefined : v)}>
      <SelectTrigger className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_BRANCH}>No branch</SelectItem>
        {branches.data?.map((b) => (
          <SelectItem key={b.id} value={b.id}>
            {b.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const brokerSchema = z.object({
  name: z.string().min(2, 'Required'),
  phone: z.string().optional(),
  commissionPercent: z.coerce.number().min(0).max(100),
  branchId: z.string().optional(),
});
type BrokerForm = z.infer<typeof brokerSchema>;

const agentSchema = z.object({
  name: z.string().min(2, 'Required'),
  phone: z.string().optional(),
  type: z.enum(['STAFF', 'INDEPENDENT']),
  commissionPercent: z.coerce.number().min(0).max(100),
  salesLimit: z.coerce.number().int().min(0).optional(),
  branchId: z.string().optional(),
});
type AgentForm = z.infer<typeof agentSchema>;

function LedgerDialog({ title, fetchLedger }: { title: string; fetchLedger: (filters?: { from?: string; to?: string }) => Promise<Ledger> }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const ledger = useQuery({
    queryKey: ['ledger', title, from, to],
    queryFn: () => fetchLedger({ from: from || undefined, to: to || undefined }),
    enabled: open,
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant="outline">Ledger</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title} ledger</DialogTitle>
        </DialogHeader>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="ledger-from">From</Label>
            <Input id="ledger-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ledger-to">To</Label>
            <Input id="ledger-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        {ledger.isLoading ? (
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        ) : ledger.data ? (
          <div className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Bookings</span>
              <span>{ledger.data.bookingCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total sales</span>
              <span>{money(ledger.data.totalSalesCents)}</span>
            </div>
            <div className="flex justify-between font-medium">
              <span>Commission owed</span>
              <span>{money(ledger.data.commissionCents)}</span>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function AddBrokerDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<z.input<typeof brokerSchema>, unknown, BrokerForm>({
    resolver: zodResolver(brokerSchema),
    defaultValues: { name: '', phone: '', commissionPercent: 5, branchId: undefined },
  });

  const mutation = useMutation({
    mutationFn: (values: BrokerForm) =>
      createBroker({
        name: values.name,
        phone: values.phone || undefined,
        commissionBps: Math.round(values.commissionPercent * 100),
        branchId: values.branchId,
      }),
    onSuccess: () => {
      toast.success('Broker added');
      queryClient.invalidateQueries({ queryKey: ['brokers'] });
      form.reset();
      setOpen(false);
    },
    onError: () => toast.error('Could not add broker'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm"><Plus />Add broker</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add broker</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="broker-name">Broker name</Label>
            <Input id="broker-name" {...form.register('name')} />
            {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="broker-phone">Phone (optional)</Label>
            <Input id="broker-phone" {...form.register('phone')} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="broker-commission">Commission (%)</Label>
            <Input id="broker-commission" type="number" min={0} max={100} step="0.1" {...form.register('commissionPercent')} />
          </div>
          <div className="space-y-1.5">
            <Label>Branch (optional)</Label>
            <BranchSelect value={form.watch('branchId')} onChange={(v) => form.setValue('branchId', v)} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Add broker
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AddAgentDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<z.input<typeof agentSchema>, unknown, AgentForm>({
    resolver: zodResolver(agentSchema),
    defaultValues: { name: '', phone: '', type: 'STAFF', commissionPercent: 5, branchId: undefined },
  });

  const mutation = useMutation({
    mutationFn: (values: AgentForm) =>
      createAgent({
        name: values.name,
        phone: values.phone || undefined,
        type: values.type,
        commissionBps: Math.round(values.commissionPercent * 100),
        salesLimit: values.salesLimit,
        branchId: values.branchId,
      }),
    onSuccess: () => {
      toast.success('Agent added');
      queryClient.invalidateQueries({ queryKey: ['agents'] });
      form.reset();
      setOpen(false);
    },
    onError: () => toast.error('Could not add agent'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm"><Plus />Add agent</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add agent</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="agent-name">Agent name</Label>
            <Input id="agent-name" {...form.register('name')} />
            {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="agent-phone">Phone (optional)</Label>
            <Input id="agent-phone" {...form.register('phone')} />
          </div>
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={form.watch('type')} onValueChange={(v) => v && form.setValue('type', v as AgentForm['type'])}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="STAFF">Staff</SelectItem>
                <SelectItem value="INDEPENDENT">Independent</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="agent-commission">Commission (%)</Label>
              <Input id="agent-commission" type="number" min={0} max={100} step="0.1" {...form.register('commissionPercent')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="agent-limit">Sales limit (optional)</Label>
              <Input id="agent-limit" type="number" min={0} {...form.register('salesLimit')} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Branch (optional)</Label>
            <BranchSelect value={form.watch('branchId')} onChange={(v) => form.setValue('branchId', v)} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Add agent
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BranchFilter({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const branches = useQuery({ queryKey: ['branches'], queryFn: listBranches });
  return (
    <Select value={value ?? NO_BRANCH} onValueChange={(v) => onChange(!v || v === NO_BRANCH ? undefined : v)}>
      <SelectTrigger className="w-56">
        <SelectValue placeholder="All branches" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_BRANCH}>All branches</SelectItem>
        {branches.data?.map((b) => (
          <SelectItem key={b.id} value={b.id}>
            {b.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function BrokersTab() {
  const queryClient = useQueryClient();
  const [branchFilter, setBranchFilter] = useState<string | undefined>(undefined);
  const brokers = useQuery({ queryKey: ['brokers', branchFilter], queryFn: () => listBrokers({ branchId: branchFilter }) });
  const branchName = useBranchName();

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => deactivateBroker(id),
    onSuccess: () => {
      toast.success('Broker deactivated');
      queryClient.invalidateQueries({ queryKey: ['brokers'] });
    },
    onError: () => toast.error('Could not deactivate broker'),
  });
  const reactivateMutation = useMutation({
    mutationFn: (id: string) => reactivateBroker(id),
    onSuccess: () => {
      toast.success('Broker reactivated');
      queryClient.invalidateQueries({ queryKey: ['brokers'] });
    },
    onError: () => toast.error('Could not reactivate broker'),
  });

  const columns: ColumnDef<Broker>[] = [
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'phone', header: 'Phone', cell: ({ row }) => row.original.phone ?? '—' },
    { id: 'commission', header: 'Commission', cell: ({ row }) => `${row.original.commissionBps / 100}%` },
    { id: 'branch', header: 'Branch', cell: ({ row }) => branchName(row.original.branchId) },
    {
      accessorKey: 'active',
      header: 'Status',
      cell: ({ row }) => <Badge variant={row.original.active ? 'default' : 'secondary'}>{row.original.active ? 'Active' : 'Inactive'}</Badge>,
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" render={<Link href={`/sales/brokers/${row.original.id}`} />}>
            <Eye />
            View
          </Button>
          {row.original.active ? (
            <Button size="sm" variant="ghost" onClick={() => deactivateMutation.mutate(row.original.id)}>
              Deactivate
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => reactivateMutation.mutate(row.original.id)}>
              Reactivate
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <BranchFilter value={branchFilter} onChange={setBranchFilter} />
        <AddBrokerDialog />
      </div>
      <DataTable
        columns={columns}
        data={brokers.data ?? []}
        isLoading={brokers.isLoading}
        emptyMessage="No brokers yet."
      />
    </div>
  );
}

function AgentsTab() {
  const queryClient = useQueryClient();
  const [branchFilter, setBranchFilter] = useState<string | undefined>(undefined);
  const agents = useQuery({ queryKey: ['agents', branchFilter], queryFn: () => listAgents({ branchId: branchFilter }) });
  const branchName = useBranchName();

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => deactivateAgent(id),
    onSuccess: () => {
      toast.success('Agent deactivated');
      queryClient.invalidateQueries({ queryKey: ['agents'] });
    },
    onError: () => toast.error('Could not deactivate agent'),
  });
  const reactivateMutation = useMutation({
    mutationFn: (id: string) => reactivateAgent(id),
    onSuccess: () => {
      toast.success('Agent reactivated');
      queryClient.invalidateQueries({ queryKey: ['agents'] });
    },
    onError: () => toast.error('Could not reactivate agent'),
  });

  const columns: ColumnDef<Agent>[] = [
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'type', header: 'Type' },
    { id: 'commission', header: 'Commission', cell: ({ row }) => `${row.original.commissionBps / 100}%` },
    { id: 'limit', header: 'Sales limit', cell: ({ row }) => row.original.salesLimit ?? '—' },
    { id: 'branch', header: 'Branch', cell: ({ row }) => branchName(row.original.branchId) },
    {
      accessorKey: 'active',
      header: 'Status',
      cell: ({ row }) => <Badge variant={row.original.active ? 'default' : 'secondary'}>{row.original.active ? 'Active' : 'Inactive'}</Badge>,
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <LedgerDialog title={row.original.name} fetchLedger={(f) => getAgentLedger(row.original.id, f)} />
          {row.original.active ? (
            <Button size="sm" variant="ghost" onClick={() => deactivateMutation.mutate(row.original.id)}>
              Deactivate
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => reactivateMutation.mutate(row.original.id)}>
              Reactivate
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <BranchFilter value={branchFilter} onChange={setBranchFilter} />
        <AddAgentDialog />
      </div>
      <DataTable columns={columns} data={agents.data ?? []} isLoading={agents.isLoading} emptyMessage="No agents yet." />
    </div>
  );
}

export default function SalesPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Sales partners" description="Brokers and agents who sell on your behalf." />

      <Tabs defaultValue="brokers">
        <TabsList>
          <TabsTrigger value="brokers">Brokers</TabsTrigger>
          <TabsTrigger value="agents">Agents</TabsTrigger>
        </TabsList>
        <TabsContent value="brokers">
          <BrokersTab />
        </TabsContent>
        <TabsContent value="agents">
          <AgentsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
