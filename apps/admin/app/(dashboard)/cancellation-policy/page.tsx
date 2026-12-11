'use client';

import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useFieldArray, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { getCancellationPolicy, setCancellationPolicy } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const tierSchema = z.object({
  hoursBeforeDeparture: z.coerce.number().int().min(0),
  refundPercent: z.coerce.number().min(0).max(100),
});
const policySchema = z.object({
  tiers: z.array(tierSchema).min(1, 'Add at least one tier'),
});
type PolicyForm = z.infer<typeof policySchema>;

export default function CancellationPolicyPage() {
  const queryClient = useQueryClient();
  const policy = useQuery({ queryKey: ['cancellation-policy'], queryFn: getCancellationPolicy });

  const form = useForm<z.input<typeof policySchema>, unknown, PolicyForm>({
    resolver: zodResolver(policySchema),
    defaultValues: { tiers: [{ hoursBeforeDeparture: 24, refundPercent: 100 }] },
  });
  const fieldArray = useFieldArray({ control: form.control, name: 'tiers' });

  useEffect(() => {
    if (!policy.data) return;
    form.reset({
      tiers: policy.data.tiers
        .slice()
        .sort((a, b) => b.hoursBeforeDeparture - a.hoursBeforeDeparture)
        .map((t) => ({ hoursBeforeDeparture: t.hoursBeforeDeparture, refundPercent: t.refundPercentBps / 100 })),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [policy.data]);

  const mutation = useMutation({
    mutationFn: (values: PolicyForm) =>
      setCancellationPolicy(
        values.tiers
          .slice()
          .sort((a, b) => b.hoursBeforeDeparture - a.hoursBeforeDeparture)
          .map((t) => ({ hoursBeforeDeparture: t.hoursBeforeDeparture, refundPercentBps: Math.round(t.refundPercent * 100) })),
      ),
    onSuccess: () => {
      toast.success('Cancellation policy saved');
      queryClient.invalidateQueries({ queryKey: ['cancellation-policy'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not save policy'),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cancellation policy"
        description="How much of a booking's payment is refunded, based on how much notice the passenger gives before departure."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Refund tiers</CardTitle>
        </CardHeader>
        <CardContent>
          {policy.isLoading ? (
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          ) : (
            <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
              <div className="space-y-3">
                {fieldArray.fields.map((field, index) => (
                  <div key={field.id} className="flex items-end gap-3">
                    <div className="w-56 space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Hours before departure</Label>
                      <Input type="number" min={0} {...form.register(`tiers.${index}.hoursBeforeDeparture`)} />
                    </div>
                    <div className="w-40 space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Refund (%)</Label>
                      <Input type="number" min={0} max={100} step="1" {...form.register(`tiers.${index}.refundPercent`)} />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={fieldArray.fields.length <= 1}
                      onClick={() => fieldArray.remove(index)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                {form.formState.errors.tiers?.message && (
                  <p className="text-xs text-destructive">{String(form.formState.errors.tiers.message)}</p>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fieldArray.append({ hoursBeforeDeparture: 0, refundPercent: 0 })}
                >
                  <Plus />
                  Add tier
                </Button>
              </div>

              <p className="text-xs text-muted-foreground">
                Tiers are matched by the most notice given first - e.g. a tier at 24 hours and another at 2 hours means a
                cancellation with 10 hours&apos; notice gets the 2-hour tier&apos;s refund percentage, not the 24-hour one&apos;s.
              </p>

              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending && <Loader2 className="animate-spin" />}
                Save policy
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
