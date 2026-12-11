'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import {
  ApiError,
  addVehicleDocument,
  assignVehicleRoute,
  createCrewMember,
  createSeatMap,
  createVehicle,
  deleteVehicle,
  deleteVehicleDocument,
  fetchFileBlobUrl,
  listCrew,
  listRoutes,
  listSeatMaps,
  listVehicleRoutes,
  listVehicles,
  unassignVehicleRoute,
  updateCrewMember,
  updateCrewStatus,
  updateSeatMap,
  updateVehicle,
  updateVehicleDocument,
  uploadFile,
  type CrewMember,
  type RouteEntity,
  type Seat,
  type SeatMap,
  type Vehicle,
  type VehicleDocument,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}

const vehicleSchema = z.object({
  plateNumber: z.string().min(2, 'Required'),
  rows: z.coerce.number().int().min(1),
  columns: z.coerce.number().int().min(1),
});
type VehicleForm = z.infer<typeof vehicleSchema>;

const editVehicleSchema = z.object({
  plateNumber: z.string().min(2, 'Required'),
  status: z.enum(['ACTIVE', 'MAINTENANCE', 'RETIRED']),
});
type EditVehicleForm = z.infer<typeof editVehicleSchema>;

const crewSchema = z.object({
  fullName: z.string().min(2, 'Required'),
  role: z.enum(['DRIVER', 'CONDUCTOR']),
});
type CrewForm = z.infer<typeof crewSchema>;

const editCrewSchema = z.object({
  fullName: z.string().min(2, 'Required'),
  phone: z.string().optional(),
  licenseNumber: z.string().optional(),
});
type EditCrewForm = z.infer<typeof editCrewSchema>;

const documentSchema = z.object({
  type: z.string().min(2, 'Required'),
  documentNumber: z.string().min(1, 'Required'),
  issuedAt: z.string().optional(),
  expiresAt: z.string().optional(),
});
type DocumentForm = z.infer<typeof documentSchema>;

const vehicleStatusTone: Record<Vehicle['status'], 'default' | 'secondary' | 'destructive'> = {
  ACTIVE: 'default',
  MAINTENANCE: 'secondary',
  RETIRED: 'destructive',
};

function AddVehicleDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<z.input<typeof vehicleSchema>, unknown, VehicleForm>({
    resolver: zodResolver(vehicleSchema),
    defaultValues: { plateNumber: '', rows: 10, columns: 4 },
  });

  const mutation = useMutation({
    mutationFn: async (values: VehicleForm) => {
      const seatMap = await createSeatMap({ name: `${values.plateNumber} seat map`, rows: values.rows, columns: values.columns });
      return createVehicle({ plateNumber: values.plateNumber, capacity: values.rows * values.columns, seatMapId: seatMap.id });
    },
    onSuccess: () => {
      toast.success('Vehicle added');
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      queryClient.invalidateQueries({ queryKey: ['seat-maps'] });
      form.reset();
      setOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not add vehicle')),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm"><Plus />Add vehicle</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add vehicle</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="plateNumber">Plate number</Label>
            <Input id="plateNumber" {...form.register('plateNumber')} />
            {form.formState.errors.plateNumber && (
              <p className="text-xs text-destructive">{form.formState.errors.plateNumber.message}</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="rows">Rows</Label>
              <Input id="rows" type="number" min={1} {...form.register('rows')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="columns">Columns</Label>
              <Input id="columns" type="number" min={1} {...form.register('columns')} />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Add vehicle
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DocumentFileField({ onUploaded }: { onUploaded: (fileId: string) => void }) {
  const [uploading, setUploading] = useState(false);
  const [uploadedName, setUploadedName] = useState<string | null>(null);

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadFile(file);
      onUploaded(uploaded.id);
      setUploadedName(uploaded.filename);
      toast.success('File uploaded');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not upload file'));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor="doc-file">Attachment (optional)</Label>
      <Input id="doc-file" type="file" onChange={onChange} disabled={uploading} />
      {uploading && <p className="text-xs text-muted-foreground">Uploading…</p>}
      {uploadedName && !uploading && <p className="text-xs text-muted-foreground">Uploaded: {uploadedName}</p>}
    </div>
  );
}

function ViewDocumentButton({ fileId }: { fileId: string }) {
  const [loading, setLoading] = useState(false);

  async function view() {
    setLoading(true);
    try {
      const url = await fetchFileBlobUrl(fileId);
      window.open(url, '_blank');
      // The new tab holds its own reference; release ours shortly after opening.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not open file'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={view} disabled={loading}>
      {loading ? <Loader2 className="animate-spin" /> : null}
      View
    </Button>
  );
}

function AddDocumentForm({ vehicleId }: { vehicleId: string }) {
  const queryClient = useQueryClient();
  const [fileId, setFileId] = useState<string | undefined>();
  const form = useForm<DocumentForm>({
    resolver: zodResolver(documentSchema),
    defaultValues: { type: '', documentNumber: '', issuedAt: '', expiresAt: '' },
  });

  const mutation = useMutation({
    mutationFn: (values: DocumentForm) =>
      addVehicleDocument(vehicleId, {
        type: values.type,
        documentNumber: values.documentNumber,
        issuedAt: values.issuedAt || undefined,
        expiresAt: values.expiresAt || undefined,
        fileId,
      }),
    onSuccess: () => {
      toast.success('Document added');
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      form.reset({ type: '', documentNumber: '', issuedAt: '', expiresAt: '' });
      setFileId(undefined);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not add document')),
  });

  return (
    <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-3 rounded-lg border border-border p-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="doc-type">Type</Label>
          <Input id="doc-type" placeholder="e.g. Insurance" {...form.register('type')} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="doc-number">Document number</Label>
          <Input id="doc-number" {...form.register('documentNumber')} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="doc-issued">Issued</Label>
          <Input id="doc-issued" type="date" {...form.register('issuedAt')} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="doc-expires">Expires</Label>
          <Input id="doc-expires" type="date" {...form.register('expiresAt')} />
        </div>
      </div>
      <DocumentFileField onUploaded={setFileId} />
      <Button type="submit" size="sm" disabled={mutation.isPending}>
        {mutation.isPending && <Loader2 className="animate-spin" />}
        Add document
      </Button>
    </form>
  );
}

function DocumentRow({ document }: { document: VehicleDocument }) {
  const queryClient = useQueryClient();
  const expired = document.expiresAt ? new Date(document.expiresAt) < new Date() : false;

  const deleteMutation = useMutation({
    mutationFn: () => deleteVehicleDocument(document.id),
    onSuccess: () => {
      toast.success('Document removed');
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not remove document')),
  });

  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-border p-2 text-sm">
      <div>
        <p className="font-medium">
          {document.type} · {document.documentNumber}
        </p>
        {document.expiresAt && (
          <Badge variant={expired ? 'destructive' : 'secondary'} className="mt-1">
            {expired ? 'Expired' : 'Expires'} {new Date(document.expiresAt).toLocaleDateString()}
          </Badge>
        )}
      </div>
      <div className="flex items-center gap-1">
        {document.fileId && <ViewDocumentButton fileId={document.fileId} />}
        <Button variant="ghost" size="icon-sm" onClick={() => deleteMutation.mutate()} disabled={deleteMutation.isPending}>
          <Trash2 />
        </Button>
      </div>
    </div>
  );
}

/** Fleet-planning only ("which vehicles serve which destinations") - informational, not
 * enforced anywhere (e.g. trip creation doesn't check this). */
function RoutesServedSection({ vehicleId }: { vehicleId: string }) {
  const queryClient = useQueryClient();
  const routes = useQuery({ queryKey: ['routes'], queryFn: listRoutes });
  const assigned = useQuery({ queryKey: ['vehicle-routes', vehicleId], queryFn: () => listVehicleRoutes(vehicleId) });

  const assignMutation = useMutation({
    mutationFn: (routeId: string) => assignVehicleRoute(vehicleId, routeId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['vehicle-routes', vehicleId] }),
    onError: (err) => toast.error(errorMessage(err, 'Could not assign route')),
  });
  const unassignMutation = useMutation({
    mutationFn: (routeId: string) => unassignVehicleRoute(vehicleId, routeId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['vehicle-routes', vehicleId] }),
    onError: (err) => toast.error(errorMessage(err, 'Could not remove route')),
  });

  function toggle(route: RouteEntity, checked: boolean) {
    if (checked) assignMutation.mutate(route.id);
    else unassignMutation.mutate(route.id);
  }

  return (
    <div className="space-y-2 border-t border-border pt-4">
      <Label>Routes served</Label>
      <p className="text-xs text-muted-foreground">Fleet-planning only - which destinations this vehicle is earmarked for.</p>
      {routes.isLoading || assigned.isLoading ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      ) : (
        <div className="max-h-48 space-y-1.5 overflow-y-auto">
          {(routes.data ?? []).map((route) => (
            <label key={route.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={assigned.data?.includes(route.id) ?? false}
                onCheckedChange={(checked) => toggle(route, checked === true)}
              />
              {route.name}
            </label>
          ))}
          {(routes.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">No routes yet.</p>}
        </div>
      )}
    </div>
  );
}

function EditVehicleDialog({ vehicle }: { vehicle: Vehicle }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<EditVehicleForm>({
    resolver: zodResolver(editVehicleSchema),
    defaultValues: { plateNumber: vehicle.plateNumber, status: vehicle.status },
  });

  useEffect(() => {
    if (open) form.reset({ plateNumber: vehicle.plateNumber, status: vehicle.status });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const mutation = useMutation({
    mutationFn: (values: EditVehicleForm) => updateVehicle(vehicle.id, values),
    onSuccess: () => {
      toast.success('Vehicle updated');
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not update vehicle')),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="icon-sm"><Pencil /></Button>} />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{vehicle.plateNumber}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-plate">Plate number</Label>
            <Input id="edit-plate" {...form.register('plateNumber')} />
          </div>
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={form.watch('status')} onValueChange={(v) => v && form.setValue('status', v as EditVehicleForm['status'])}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="MAINTENANCE">Maintenance</SelectItem>
                <SelectItem value="RETIRED">Retired</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending && <Loader2 className="animate-spin" />}
            Save
          </Button>
        </form>

        <div className="space-y-2 border-t border-border pt-4">
          <Label>Documents</Label>
          <div className="space-y-2">
            {vehicle.documents.length === 0 && <p className="text-sm text-muted-foreground">No documents yet.</p>}
            {vehicle.documents.map((d) => (
              <DocumentRow key={d.id} document={d} />
            ))}
          </div>
          <AddDocumentForm vehicleId={vehicle.id} />
        </div>

        <RoutesServedSection vehicleId={vehicle.id} />
      </DialogContent>
    </Dialog>
  );
}

function DeleteVehicleButton({ vehicle }: { vehicle: Vehicle }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => deleteVehicle(vehicle.id),
    onSuccess: () => {
      toast.success('Vehicle deleted');
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not delete vehicle')),
  });

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="ghost" size="icon-sm"><Trash2 /></Button>} />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {vehicle.plateNumber}?</AlertDialogTitle>
          <AlertDialogDescription>
            This can&apos;t be undone. Prefer setting status to Retired instead if this vehicle has trip history.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel render={<Button variant="outline" />}>Cancel</AlertDialogCancel>
          <AlertDialogAction render={<Button variant="destructive" onClick={() => mutation.mutate()} />}>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function AddCrewDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<CrewForm>({ resolver: zodResolver(crewSchema), defaultValues: { fullName: '', role: 'DRIVER' } });

  const mutation = useMutation({
    mutationFn: (values: CrewForm) => createCrewMember(values),
    onSuccess: () => {
      toast.success('Crew member added');
      queryClient.invalidateQueries({ queryKey: ['crew'] });
      form.reset();
      setOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not add crew member')),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm"><Plus />Add crew</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add crew member</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="fullName">Full name</Label>
            <Input id="fullName" {...form.register('fullName')} />
            {form.formState.errors.fullName && <p className="text-xs text-destructive">{form.formState.errors.fullName.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Role</Label>
            <Select value={form.watch('role')} onValueChange={(v) => v && form.setValue('role', v as CrewForm['role'])}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="DRIVER">Driver</SelectItem>
                <SelectItem value="CONDUCTOR">Conductor</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Add crew member
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditCrewDialog({ crew }: { crew: CrewMember }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<EditCrewForm>({
    resolver: zodResolver(editCrewSchema),
    defaultValues: { fullName: crew.fullName, phone: crew.phone ?? '', licenseNumber: crew.licenseNumber ?? '' },
  });

  useEffect(() => {
    if (open) form.reset({ fullName: crew.fullName, phone: crew.phone ?? '', licenseNumber: crew.licenseNumber ?? '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const mutation = useMutation({
    mutationFn: (values: EditCrewForm) => updateCrewMember(crew.id, values),
    onSuccess: () => {
      toast.success('Crew member updated');
      queryClient.invalidateQueries({ queryKey: ['crew'] });
      setOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not update crew member')),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="icon-sm"><Pencil /></Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit crew member</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-crew-name">Full name</Label>
            <Input id="edit-crew-name" {...form.register('fullName')} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-crew-phone">Phone</Label>
            <Input id="edit-crew-phone" {...form.register('phone')} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-crew-license">License number</Label>
            <Input id="edit-crew-license" {...form.register('licenseNumber')} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CrewStatusToggle({ crew }: { crew: CrewMember }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => updateCrewStatus(crew.id, crew.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'),
    onSuccess: () => {
      toast.success(crew.status === 'ACTIVE' ? 'Crew member suspended' : 'Crew member reactivated');
      queryClient.invalidateQueries({ queryKey: ['crew'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not update status')),
  });

  return (
    <Button variant="outline" size="sm" onClick={() => mutation.mutate()} disabled={mutation.isPending}>
      {mutation.isPending && <Loader2 className="animate-spin" />}
      {crew.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
    </Button>
  );
}

function SeatMapEditorDialog({ seatMap, open, onOpenChange }: { seatMap: SeatMap; open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const [seats, setSeats] = useState<Seat[]>(seatMap.seats ?? []);

  useEffect(() => {
    if (open) setSeats(seatMap.seats ?? []);
  }, [open, seatMap]);

  const mutation = useMutation({
    mutationFn: () => updateSeatMap(seatMap.id, { seats: seats.map((s) => ({ id: s.id, type: s.type })) }),
    onSuccess: () => {
      toast.success('Seat template saved');
      queryClient.invalidateQueries({ queryKey: ['seat-maps'] });
      onOpenChange(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not save seat template')),
  });

  function toggleSeat(seatId: string) {
    setSeats((prev) => prev.map((s) => (s.id === seatId ? { ...s, type: s.type === 'VIP' ? 'STANDARD' : 'VIP' } : s)));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{seatMap.name}</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          {seatMap.rows} rows × {seatMap.columns} columns - rows and columns can&apos;t be changed after creation. Click a seat to toggle
          Standard/VIP.
        </p>
        <div
          className="grid gap-2"
          style={{ gridTemplateColumns: `repeat(${seatMap.columns}, minmax(0, 1fr))` }}
        >
          {seats.map((seat) => (
            <button
              key={seat.id}
              type="button"
              onClick={() => toggleSeat(seat.id)}
              className={cn(
                'rounded-md border px-2 py-2 text-xs font-medium transition-colors',
                seat.type === 'VIP' ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted',
              )}
            >
              {seat.seatNumber}
            </button>
          ))}
        </div>
        <DialogFooter>
          <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
            {mutation.isPending && <Loader2 className="animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SeatTemplatesTab() {
  const seatMaps = useQuery({ queryKey: ['seat-maps'], queryFn: listSeatMaps });
  const [editing, setEditing] = useState<SeatMap | null>(null);

  const columns: ColumnDef<SeatMap>[] = [
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'rows', header: 'Rows' },
    { accessorKey: 'columns', header: 'Columns' },
    { accessorKey: 'seatCount', header: 'Seats' },
  ];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        A seat template is created alongside a vehicle (Vehicles tab) and can be reused across multiple vehicles. Click a row to mark
        individual seats as VIP.
      </p>
      <DataTable
        columns={columns}
        data={seatMaps.data ?? []}
        isLoading={seatMaps.isLoading}
        emptyMessage="No seat templates yet."
        onRowClick={(sm) => setEditing(sm)}
      />
      {editing && <SeatMapEditorDialog seatMap={editing} open={!!editing} onOpenChange={(o) => !o && setEditing(null)} />}
    </div>
  );
}

export default function FleetPage() {
  const vehicles = useQuery({ queryKey: ['vehicles'], queryFn: listVehicles });
  const crew = useQuery({ queryKey: ['crew'], queryFn: listCrew });

  const vehicleColumns: ColumnDef<Vehicle>[] = [
    { accessorKey: 'plateNumber', header: 'Plate number' },
    { accessorKey: 'capacity', header: 'Capacity', cell: ({ row }) => `${row.original.capacity} seats` },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={vehicleStatusTone[row.original.status]}>{row.original.status}</Badge>,
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex justify-end gap-1">
          <EditVehicleDialog vehicle={row.original} />
          <DeleteVehicleButton vehicle={row.original} />
        </div>
      ),
    },
  ];

  const crewColumns: ColumnDef<CrewMember>[] = [
    { accessorKey: 'fullName', header: 'Full name' },
    { accessorKey: 'role', header: 'Role' },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={row.original.status === 'ACTIVE' ? 'default' : 'destructive'}>{row.original.status}</Badge>,
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex justify-end gap-2">
          <CrewStatusToggle crew={row.original} />
          <EditCrewDialog crew={row.original} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Fleet" description="Vehicles and crew for your operation." />

      <Tabs defaultValue="vehicles">
        <TabsList>
          <TabsTrigger value="vehicles">Vehicles</TabsTrigger>
          <TabsTrigger value="crew">Crew</TabsTrigger>
          <TabsTrigger value="seat-templates">Seat templates</TabsTrigger>
        </TabsList>

        <TabsContent value="vehicles" className="space-y-4">
          <div className="flex justify-end">
            <AddVehicleDialog />
          </div>
          <DataTable columns={vehicleColumns} data={vehicles.data ?? []} isLoading={vehicles.isLoading} emptyMessage="No vehicles yet." />
        </TabsContent>

        <TabsContent value="crew" className="space-y-4">
          <div className="flex justify-end">
            <AddCrewDialog />
          </div>
          <DataTable columns={crewColumns} data={crew.data ?? []} isLoading={crew.isLoading} emptyMessage="No crew members yet." />
        </TabsContent>

        <TabsContent value="seat-templates">
          <SeatTemplatesTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
