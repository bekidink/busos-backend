'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useFieldArray, useForm, type UseFieldArrayReturn, type UseFormReturn } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  ApiError,
  createRoute,
  createStop,
  deleteRoute,
  deleteStop,
  fetchFileBlobUrl,
  listRoutes,
  listStops,
  updateRoute,
  updateStop,
  uploadFile,
  type RouteEntity,
  type Stop,
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}

const stopSchema = z.object({
  name: z.string().min(2, 'Required'),
  city: z.string().min(2, 'Required'),
});
type StopForm = z.infer<typeof stopSchema>;

const editStopSchema = z.object({
  name: z.string().min(2, 'Required'),
  city: z.string().min(2, 'Required'),
  description: z.string().optional(),
});
type EditStopForm = z.infer<typeof editStopSchema>;

const routeStopSchema = z.object({
  stopId: z.string().min(1, 'Pick a stop'),
  distanceFromOriginKm: z.coerce.number().min(0),
  offsetMinutes: z.coerce.number().min(0),
});
const routeSchema = z.object({
  name: z.string().min(2, 'Required'),
  code: z.string().min(1, 'Required'),
  stops: z.array(routeStopSchema).min(1, 'Add at least one stop'),
});
type RouteForm = z.infer<typeof routeSchema>;
const editRouteSchema = z.object({
  name: z.string().min(2, 'Required'),
  stops: z.array(routeStopSchema).min(1, 'Add at least one stop'),
});
type EditRouteForm = z.infer<typeof editRouteSchema>;

function AddStopDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<StopForm>({ resolver: zodResolver(stopSchema), defaultValues: { name: '', city: '' } });

  const mutation = useMutation({
    mutationFn: (values: StopForm) => createStop(values),
    onSuccess: () => {
      toast.success('Stop added');
      queryClient.invalidateQueries({ queryKey: ['stops'] });
      form.reset();
      setOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not add stop')),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm"><Plus />Add stop</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add stop</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="name">Name</Label>
            <Input id="name" {...form.register('name')} />
            {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="city">City</Label>
            <Input id="city" {...form.register('city')} />
            {form.formState.errors.city && <p className="text-xs text-destructive">{form.formState.errors.city.message}</p>}
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Add stop
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function StopImageField({ onUploaded }: { onUploaded: (fileId: string) => void }) {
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
      toast.success('Image uploaded');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not upload image'));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor="stop-image">Photo (optional)</Label>
      <Input id="stop-image" type="file" accept="image/*" onChange={onChange} disabled={uploading} />
      {uploading && <p className="text-xs text-muted-foreground">Uploading…</p>}
      {uploadedName && !uploading && <p className="text-xs text-muted-foreground">Uploaded: {uploadedName}</p>}
    </div>
  );
}

function ViewStopImageButton({ fileId }: { fileId: string }) {
  const [loading, setLoading] = useState(false);

  async function view() {
    setLoading(true);
    try {
      const url = await fetchFileBlobUrl(fileId);
      window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not open image'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={view} disabled={loading}>
      {loading ? <Loader2 className="animate-spin" /> : null}
      View image
    </Button>
  );
}

function EditStopDialog({ stop }: { stop: Stop }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const [imageFileId, setImageFileId] = useState<string | undefined>(stop.imageFileId ?? undefined);
  const form = useForm<EditStopForm>({
    resolver: zodResolver(editStopSchema),
    defaultValues: { name: stop.name, city: stop.city, description: stop.description ?? '' },
  });

  useEffect(() => {
    if (open) {
      form.reset({ name: stop.name, city: stop.city, description: stop.description ?? '' });
      setImageFileId(stop.imageFileId ?? undefined);
    }
  }, [open, stop, form]);

  const mutation = useMutation({
    mutationFn: (values: EditStopForm) => updateStop(stop.id, { ...values, imageFileId }),
    onSuccess: () => {
      toast.success('Stop updated');
      queryClient.invalidateQueries({ queryKey: ['stops'] });
      setOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not update stop')),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="icon-sm"><Pencil /></Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit stop</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-name">Name</Label>
            <Input id="edit-name" {...form.register('name')} />
            {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-city">City</Label>
            <Input id="edit-city" {...form.register('city')} />
            {form.formState.errors.city && <p className="text-xs text-destructive">{form.formState.errors.city.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-description">Destination description (optional)</Label>
            <Textarea id="edit-description" placeholder="A marketing blurb shown to passengers" {...form.register('description')} />
          </div>
          <div className="space-y-2">
            <StopImageField onUploaded={setImageFileId} />
            {imageFileId && <ViewStopImageButton fileId={imageFileId} />}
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

function DeleteStopButton({ stop }: { stop: Stop }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => deleteStop(stop.id),
    onSuccess: () => {
      toast.success('Stop deleted');
      queryClient.invalidateQueries({ queryKey: ['stops'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not delete stop')),
  });

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="ghost" size="icon-sm"><Trash2 /></Button>} />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {stop.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            This can&apos;t be undone. Stops used by a route can&apos;t be deleted until removed from that route first.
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

// react-hook-form's Path<T>/ArrayPath<T> generics don't unify across the two sibling form
// shapes (route create has `code`, edit doesn't) - this helper is an internal implementation
// detail shared by both dialogs, so `any` here is a deliberate, narrow escape hatch rather than
// fighting RHF's generic variance for no runtime benefit.
function RouteStopFields({
  form,
  fieldArray,
  stops,
}: {
  form: UseFormReturn<any>;
  fieldArray: UseFieldArrayReturn<any, 'stops', 'id'>;
  stops: Stop[];
}) {
  return (
    <div className="space-y-2">
      <Label>Stops, in order (origin first)</Label>
      {fieldArray.fields.map((field, index) => (
        <div key={field.id} className="flex items-end gap-2 rounded-lg border border-border p-2">
          <div className="flex-1 space-y-1.5">
            <Label className="text-xs text-muted-foreground">Stop</Label>
            <Select value={form.watch(`stops.${index}.stopId`)} onValueChange={(v: string | null) => form.setValue(`stops.${index}.stopId`, v ?? '')}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select a stop" />
              </SelectTrigger>
              <SelectContent>
                {stops.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name} ({s.city})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="w-28 space-y-1.5">
            <Label className="text-xs text-muted-foreground">Dist. (km)</Label>
            <Input type="number" min={0} {...form.register(`stops.${index}.distanceFromOriginKm`)} />
          </div>
          <div className="w-28 space-y-1.5">
            <Label className="text-xs text-muted-foreground">Offset (min)</Label>
            <Input type="number" min={0} {...form.register(`stops.${index}.offsetMinutes`)} />
          </div>
          <Button type="button" variant="ghost" size="icon" disabled={fieldArray.fields.length <= 1} onClick={() => fieldArray.remove(index)}>
            <Trash2 />
          </Button>
        </div>
      ))}
      {form.formState.errors.stops?.message && <p className="text-xs text-destructive">{String(form.formState.errors.stops.message)}</p>}
      <Button type="button" variant="outline" size="sm" onClick={() => fieldArray.append({ stopId: '', distanceFromOriginKm: 0, offsetMinutes: 0 })}>
        <Plus />
        Add stop
      </Button>
    </div>
  );
}

function CreateRouteDialog({ stops }: { stops: Stop[] }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<z.input<typeof routeSchema>, unknown, RouteForm>({
    resolver: zodResolver(routeSchema),
    defaultValues: { name: '', code: '', stops: [{ stopId: '', distanceFromOriginKm: 0, offsetMinutes: 0 }] },
  });
  const fieldArray = useFieldArray({ control: form.control, name: 'stops' });

  const mutation = useMutation({
    mutationFn: (values: RouteForm) => createRoute(values),
    onSuccess: () => {
      toast.success('Route created');
      queryClient.invalidateQueries({ queryKey: ['routes'] });
      form.reset({ name: '', code: '', stops: [{ stopId: '', distanceFromOriginKm: 0, offsetMinutes: 0 }] });
      setOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not create route')),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm"><Plus />Create route</Button>} />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create route</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="route-name">Name</Label>
              <Input id="route-name" {...form.register('name')} />
              {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="route-code">Code</Label>
              <Input id="route-code" {...form.register('code')} />
              {form.formState.errors.code && <p className="text-xs text-destructive">{form.formState.errors.code.message}</p>}
            </div>
          </div>
          <RouteStopFields form={form} fieldArray={fieldArray} stops={stops} />
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Create route
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditRouteDialog({ route, stops }: { route: RouteEntity; stops: Stop[] }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const sortedStops = route.stops
    .slice()
    .sort((a, b) => a.sequence - b.sequence)
    .map((s) => ({ stopId: s.stopId, distanceFromOriginKm: s.distanceFromOriginKm, offsetMinutes: s.offsetMinutes }));
  const form = useForm<z.input<typeof editRouteSchema>, unknown, EditRouteForm>({
    resolver: zodResolver(editRouteSchema),
    defaultValues: { name: route.name, stops: sortedStops },
  });
  const fieldArray = useFieldArray({ control: form.control, name: 'stops' });

  useEffect(() => {
    if (open) form.reset({ name: route.name, stops: sortedStops });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const mutation = useMutation({
    mutationFn: (values: EditRouteForm) => updateRoute(route.id, values),
    onSuccess: () => {
      toast.success('Route updated');
      queryClient.invalidateQueries({ queryKey: ['routes'] });
      setOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not update route')),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="icon-sm"><Pencil /></Button>} />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit route</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-route-name">Name</Label>
            <Input id="edit-route-name" {...form.register('name')} />
            {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
          </div>
          <p className="text-xs text-muted-foreground">Code can&apos;t be changed after creation.</p>
          <RouteStopFields form={form} fieldArray={fieldArray} stops={stops} />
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

function DeleteRouteButton({ route }: { route: RouteEntity }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => deleteRoute(route.id),
    onSuccess: () => {
      toast.success('Route deleted');
      queryClient.invalidateQueries({ queryKey: ['routes'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not delete route')),
  });

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="ghost" size="icon-sm"><Trash2 /></Button>} />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {route.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            This can&apos;t be undone. Routes with scheduled trips can&apos;t be deleted - cancel or complete those trips first.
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

export default function NetworkPage() {
  const stops = useQuery({ queryKey: ['stops'], queryFn: listStops });
  const routes = useQuery({ queryKey: ['routes'], queryFn: listRoutes });

  const stopColumns: ColumnDef<Stop>[] = [
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'city', header: 'City' },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex justify-end gap-1">
          <EditStopDialog stop={row.original} />
          <DeleteStopButton stop={row.original} />
        </div>
      ),
    },
  ];

  const routeColumns: ColumnDef<RouteEntity>[] = [
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'code', header: 'Code' },
    { id: 'stopCount', header: 'Stops', cell: ({ row }) => row.original.stops.length },
    {
      id: 'stopNames',
      header: 'Route',
      cell: ({ row }) =>
        row.original.stops
          .slice()
          .sort((a, b) => a.sequence - b.sequence)
          .map((s) => s.stop?.name ?? s.stopId.slice(0, 8))
          .join(' → '),
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex justify-end gap-1">
          <EditRouteDialog route={row.original} stops={stops.data ?? []} />
          <DeleteRouteButton route={row.original} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Network" description="Stops and routes for your operation." />

      <Tabs defaultValue="stops">
        <TabsList>
          <TabsTrigger value="stops">Stops</TabsTrigger>
          <TabsTrigger value="routes">Routes</TabsTrigger>
        </TabsList>

        <TabsContent value="stops" className="space-y-4">
          <div className="flex justify-end">
            <AddStopDialog />
          </div>
          <DataTable columns={stopColumns} data={stops.data ?? []} isLoading={stops.isLoading} emptyMessage="No stops yet." />
        </TabsContent>

        <TabsContent value="routes" className="space-y-4">
          <div className="flex justify-end">
            <CreateRouteDialog stops={stops.data ?? []} />
          </div>
          <DataTable columns={routeColumns} data={routes.data ?? []} isLoading={routes.isLoading} emptyMessage="No routes yet." />
        </TabsContent>
      </Tabs>
    </div>
  );
}
