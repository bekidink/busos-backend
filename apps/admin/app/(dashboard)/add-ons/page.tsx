'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  ADD_ON_CATEGORIES,
  createAddOnService,
  deleteAddOnService,
  listAddOnServices,
  listRoutes,
  updateAddOnService,
  type AddOnCategory,
  type AddOnService,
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

function money(cents: number) {
  return (cents / 100).toFixed(2);
}

const NO_ROUTE = '__tenant_wide__';
const NO_CATEGORY = '__all_categories__';

const categoryTone: Record<AddOnCategory, 'default' | 'secondary' | 'outline'> = {
  FOOD: 'default',
  BAGGAGE_ALLOWANCE: 'secondary',
  LOUNGE: 'outline',
  OTHER: 'secondary',
};

const categoryLabel: Record<AddOnCategory, string> = {
  FOOD: 'Food',
  BAGGAGE_ALLOWANCE: 'Baggage allowance',
  LOUNGE: 'Lounge',
  OTHER: 'Other',
};

function useRouteName() {
  const routes = useQuery({ queryKey: ['routes'], queryFn: listRoutes });
  return (routeId?: string | null) => {
    if (!routeId) return 'Tenant-wide';
    return routes.data?.find((r) => r.id === routeId)?.name ?? '—';
  };
}

function RouteSelect({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const routes = useQuery({ queryKey: ['routes'], queryFn: listRoutes });
  return (
    <Select value={value ?? NO_ROUTE} onValueChange={(v) => onChange(!v || v === NO_ROUTE ? undefined : v)}>
      <SelectTrigger className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_ROUTE}>Tenant-wide (no specific route)</SelectItem>
        {routes.data?.map((r) => (
          <SelectItem key={r.id} value={r.id}>
            {r.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const addOnSchema = z.object({
  name: z.string().min(2, 'Required'),
  description: z.string().optional(),
  category: z.enum(ADD_ON_CATEGORIES),
  priceAmount: z.coerce.number().min(0, 'Must be 0 or more'),
  routeId: z.string().optional(),
});
type AddOnForm = z.infer<typeof addOnSchema>;

function AddOnDialog({ addOn, trigger }: { addOn?: AddOnService; trigger: React.ReactElement }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const isEdit = !!addOn;
  const form = useForm<z.input<typeof addOnSchema>, unknown, AddOnForm>({
    resolver: zodResolver(addOnSchema),
    defaultValues: {
      name: addOn?.name ?? '',
      description: addOn?.description ?? '',
      category: addOn?.category ?? 'OTHER',
      priceAmount: addOn ? addOn.priceCents / 100 : 0,
      routeId: addOn?.routeId ?? undefined,
    },
  });

  const mutation = useMutation({
    mutationFn: (values: AddOnForm) => {
      const priceCents = Math.round(values.priceAmount * 100);
      if (isEdit && addOn) {
        return updateAddOnService(addOn.id, {
          name: values.name,
          description: values.description || undefined,
          category: values.category,
          priceCents,
        });
      }
      return createAddOnService({
        name: values.name,
        description: values.description || undefined,
        category: values.category,
        priceCents,
        routeId: values.routeId,
      });
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Add-on updated' : 'Add-on created');
      queryClient.invalidateQueries({ queryKey: ['add-on-services'] });
      form.reset();
      setOpen(false);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not save add-on'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit add-on service' : 'New add-on service'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="addon-name">Name</Label>
            <Input id="addon-name" {...form.register('name')} />
            {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="addon-description">Description (optional)</Label>
            <Textarea id="addon-description" rows={2} {...form.register('description')} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select value={form.watch('category')} onValueChange={(v) => v && form.setValue('category', v as AddOnCategory)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ADD_ON_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {categoryLabel[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="addon-price">Price</Label>
              <Input id="addon-price" type="number" min={0} step="0.01" {...form.register('priceAmount')} />
              {form.formState.errors.priceAmount && <p className="text-xs text-destructive">{form.formState.errors.priceAmount.message}</p>}
            </div>
          </div>
          {!isEdit && (
            <div className="space-y-1.5">
              <Label>Route scope</Label>
              <RouteSelect value={form.watch('routeId')} onChange={(v) => form.setValue('routeId', v)} />
            </div>
          )}
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              {isEdit ? 'Save changes' : 'Create add-on'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteAddOnButton({ addOn }: { addOn: AddOnService }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => deleteAddOnService(addOn.id),
    onSuccess: () => {
      toast.success('Add-on deleted');
      queryClient.invalidateQueries({ queryKey: ['add-on-services'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not delete add-on'),
  });

  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={
          <Button size="sm" variant="ghost" disabled={mutation.isPending}>
            <Trash2 />
          </Button>
        }
      />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {addOn.name}?</AlertDialogTitle>
          <AlertDialogDescription>This removes the add-on service from the catalog. This can&apos;t be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction onClick={() => mutation.mutate()}>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ActiveToggle({ addOn }: { addOn: AddOnService }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => updateAddOnService(addOn.id, { active: !addOn.active }),
    onSuccess: () => {
      toast.success(addOn.active ? 'Add-on deactivated' : 'Add-on activated');
      queryClient.invalidateQueries({ queryKey: ['add-on-services'] });
    },
    onError: () => toast.error('Could not change active state'),
  });

  return (
    <Button size="sm" variant="ghost" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
      <Badge variant={addOn.active ? 'default' : 'secondary'}>{addOn.active ? 'Active' : 'Inactive'}</Badge>
    </Button>
  );
}

export default function AddOnsPage() {
  const [category, setCategory] = useState<AddOnCategory | undefined>(undefined);
  const addOns = useQuery({ queryKey: ['add-on-services', category], queryFn: () => listAddOnServices({ category }) });
  const routeName = useRouteName();

  const columns: ColumnDef<AddOnService>[] = [
    { accessorKey: 'name', header: 'Name' },
    {
      id: 'category',
      header: 'Category',
      cell: ({ row }) => <Badge variant={categoryTone[row.original.category]}>{categoryLabel[row.original.category]}</Badge>,
    },
    { id: 'price', header: 'Price', cell: ({ row }) => money(row.original.priceCents) },
    { id: 'route', header: 'Route scope', cell: ({ row }) => routeName(row.original.routeId) },
    { id: 'active', header: 'Status', cell: ({ row }) => <ActiveToggle addOn={row.original} /> },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex items-center justify-end gap-1">
          <AddOnDialog
            addOn={row.original}
            trigger={
              <Button size="sm" variant="ghost">
                <Pencil />
              </Button>
            }
          />
          <DeleteAddOnButton addOn={row.original} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Add-on services"
        description="Ancillary services sold alongside tickets - meals, extra baggage allowance, lounge access and more."
        action={
          <AddOnDialog
            trigger={
              <Button size="sm">
                <Plus />
                New add-on
              </Button>
            }
          />
        }
      />

      <div className="flex items-center gap-2">
        <Select value={category ?? NO_CATEGORY} onValueChange={(v) => setCategory(!v || v === NO_CATEGORY ? undefined : (v as AddOnCategory))}>
          <SelectTrigger className="w-56">
            <SelectValue placeholder="All categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_CATEGORY}>All categories</SelectItem>
            {ADD_ON_CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>
                {categoryLabel[c]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <DataTable columns={columns} data={addOns.data ?? []} isLoading={addOns.isLoading} emptyMessage="No add-on services yet." />
    </div>
  );
}
