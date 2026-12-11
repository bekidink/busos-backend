'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Check, Copy, Loader2, ShieldAlert, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError, provisionTenant, type ProvisionedTenant } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}

const schema = z.object({
  tenantName: z.string().min(2, 'Required'),
  tenantSlug: z
    .string()
    .min(2, 'Required')
    .regex(/^[a-z0-9-]+$/, 'Lowercase letters, numbers and hyphens only'),
  fullName: z.string().min(2, 'Required'),
  email: z.string().email('Enter a valid email'),
  phone: z.string().optional(),
});
type FormValues = z.infer<typeof schema>;

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="flex items-center gap-2">
        <code className="flex-1 truncate rounded-lg border border-border bg-muted px-2.5 py-1.5 text-sm">{value}</code>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check className="text-primary" /> : <Copy />}
        </Button>
      </div>
    </div>
  );
}

function ResultReveal({ result, onDone }: { result: ProvisionedTenant; onDone: () => void }) {
  return (
    <Card className="border-primary/30">
      <CardHeader>
        <CardTitle className="text-base">Tenant created</CardTitle>
        <CardDescription>
          This temporary password is shown only once - copy it now and hand it to the new owner securely. It will not be shown again.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <CopyField label="Tenant" value={`${result.tenant.name} (@${result.tenant.slug})`} />
        <CopyField label="Owner" value={`${result.owner.fullName} <${result.owner.email ?? result.owner.phone ?? ''}>`} />
        <CopyField label="Temporary password" value={result.temporaryPassword} />
        <Button className="w-full" onClick={onDone}>
          Onboard another tenant
        </Button>
      </CardContent>
    </Card>
  );
}

export default function OnboardTenantPage() {
  const { user } = useAuth();
  const [result, setResult] = useState<ProvisionedTenant | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { tenantName: '', tenantSlug: '', fullName: '', email: '', phone: '' },
  });

  const mutation = useMutation({
    mutationFn: provisionTenant,
    onSuccess: (data) => {
      setResult(data);
      reset();
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not onboard this tenant.')),
  });

  if (!user?.isSuperAdmin) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-2 text-center text-muted-foreground">
        <ShieldAlert className="size-8" />
        <p className="font-medium text-foreground">You don&apos;t have access to this page</p>
        <p className="text-sm">Tenant onboarding is restricted to BusOS platform administrators.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <PageHeader title="Onboard a new tenant" description="Self-service signup is disabled - create new operator accounts here." />

      {result ? (
        <ResultReveal result={result} onDone={() => setResult(null)} />
      ) : (
        <Card>
          <CardHeader className="flex-row items-center gap-2 space-y-0">
            <UserPlus className="size-4 text-muted-foreground" />
            <CardTitle className="text-base">New operator details</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="tenantName">Company name</Label>
                <Input id="tenantName" placeholder="Selam Bus" {...register('tenantName')} />
                {errors.tenantName && <p className="text-xs text-destructive">{errors.tenantName.message}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tenantSlug">Operator code</Label>
                <Input id="tenantSlug" placeholder="selam-bus" {...register('tenantSlug')} />
                <p className="text-xs text-muted-foreground">Used in the owner&apos;s staff login - lowercase, no spaces.</p>
                {errors.tenantSlug && <p className="text-xs text-destructive">{errors.tenantSlug.message}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fullName">Owner&apos;s full name</Label>
                <Input id="fullName" {...register('fullName')} />
                {errors.fullName && <p className="text-xs text-destructive">{errors.fullName.message}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="email">Owner&apos;s email</Label>
                <Input id="email" type="email" {...register('email')} />
                {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="phone">Owner&apos;s phone (optional)</Label>
                <Input id="phone" {...register('phone')} />
              </div>

              <Button type="submit" disabled={mutation.isPending} className="w-full">
                {mutation.isPending && <Loader2 className="animate-spin" />}
                {mutation.isPending ? 'Creating tenant…' : 'Create tenant'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
