'use client';

import { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError, getDistrict, listStops, updateStop, type Stop } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}

function AssignStopControl({ districtId, assignedStopIds }: { districtId: string; assignedStopIds: string[] }) {
  const [stopId, setStopId] = useState('');
  const queryClient = useQueryClient();
  const stops = useQuery({ queryKey: ['stops'], queryFn: listStops });

  const mutation = useMutation({
    mutationFn: (id: string) => updateStop(id, { districtId }),
    onSuccess: () => {
      toast.success('Stop assigned');
      queryClient.invalidateQueries({ queryKey: ['district', districtId] });
      queryClient.invalidateQueries({ queryKey: ['stops'] });
      setStopId('');
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not assign stop')),
  });

  const available = (stops.data ?? []).filter((s) => !assignedStopIds.includes(s.id));

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="w-64 space-y-1.5">
        <Label>Assign a stop to this district</Label>
        <Select value={stopId} onValueChange={(v) => setStopId(v ?? '')}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Select a stop" />
          </SelectTrigger>
          <SelectContent>
            {available.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name} ({s.city})
                {s.districtId ? ' · currently in another district' : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button size="sm" disabled={!stopId || mutation.isPending} onClick={() => mutation.mutate(stopId)}>
        {mutation.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
        Assign
      </Button>
    </div>
  );
}

function RemoveStopButton({ districtId, stopId }: { districtId: string; stopId: string }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => updateStop(stopId, { districtId: null }),
    onSuccess: () => {
      toast.success('Stop removed from district');
      queryClient.invalidateQueries({ queryKey: ['district', districtId] });
      queryClient.invalidateQueries({ queryKey: ['stops'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not remove stop')),
  });

  return (
    <Button variant="ghost" size="icon-sm" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
      <X />
    </Button>
  );
}

export default function DistrictDetailPage({ params }: { params: Promise<{ districtId: string }> }) {
  const { districtId } = use(params);
  const district = useQuery({ queryKey: ['district', districtId], queryFn: () => getDistrict(districtId) });

  if (district.isLoading || !district.data) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }

  const d = district.data;

  const stopColumns: ColumnDef<Stop>[] = [
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'city', header: 'City' },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex justify-end">
          <RemoveStopButton districtId={districtId} stopId={row.original.id} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={d.name}
        description={d.description ?? undefined}
        action={<Badge variant={d.status === 'ACTIVE' ? 'secondary' : 'destructive'}>{d.status}</Badge>}
      />

      {d.status === 'SUSPENDED' && d.cancelReason && (
        <Card>
          <CardContent className="pt-4 text-sm">
            <p className="text-xs text-muted-foreground">Suspension reason</p>
            <p className="font-medium">{d.cancelReason}</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Stops</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <AssignStopControl districtId={districtId} assignedStopIds={d.stops.map((s) => s.id)} />
          <DataTable columns={stopColumns} data={d.stops} emptyMessage="No stops assigned to this district yet." />
        </CardContent>
      </Card>
    </div>
  );
}
