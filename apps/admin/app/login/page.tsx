'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Bus, Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { googleAuthUrl } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const schema = z.object({
  identifier: z.string().min(1, 'Required'),
  password: z.string().min(1, 'Required'),
  tenantSlug: z.string().optional(),
});
type FormValues = z.infer<typeof schema>;

export default function LoginPage() {
  const { signIn } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { identifier: '', password: '', tenantSlug: '' } });

  async function onSubmit(values: FormValues) {
    setError(null);
    try {
      await signIn(values.identifier, values.password, values.tenantSlug || undefined);
      router.push('/');
    } catch {
      setError('Invalid email/phone, password, or operator code.');
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 px-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Bus className="size-6" />
          </div>
          <CardTitle className="text-xl">BusOS Admin</CardTitle>
          <CardDescription>Sign in to your operator account</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="identifier">Email or phone</Label>
              <Input id="identifier" autoComplete="username" {...register('identifier')} />
              {errors.identifier && <p className="text-xs text-destructive">{errors.identifier.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" autoComplete="current-password" {...register('password')} />
              {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tenantSlug">Operator code (optional)</Label>
              <Input id="tenantSlug" placeholder="If you have more than one" {...register('tenantSlug')} />
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <Button type="submit" disabled={isSubmitting} className="w-full">
              {isSubmitting && <Loader2 className="size-4 animate-spin" />}
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          <div className="my-4 flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">or</span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <Button variant="outline" className="w-full" render={<a href={googleAuthUrl()} />}>
            <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.82-.07-1.42-.22-2.04H12v3.7h6.47c-.13 1.03-.83 2.58-2.39 3.62l-.02.15 3.47 2.68.24.02c2.21-2.03 3.47-5.02 3.47-8.13Z"
              />
              <path
                fill="#34A853"
                d="M12 23.5c3.14 0 5.78-1.03 7.7-2.8l-3.68-2.85c-.98.68-2.3 1.16-4.02 1.16-3.07 0-5.68-2.03-6.61-4.83l-.14.01-3.6 2.78-.05.14C3.6 20.91 7.5 23.5 12 23.5Z"
              />
              <path
                fill="#FBBC05"
                d="M5.39 14.18A7.54 7.54 0 0 1 4.96 12c0-.76.14-1.5.39-2.18l-.01-.15L1.7 6.84l-.12.06A11.5 11.5 0 0 0 .5 12c0 1.86.45 3.62 1.08 5.1l3.81-2.92Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.99c2.18 0 3.65.94 4.49 1.73l3.28-3.2C17.76 1.7 15.14.5 12 .5 7.5.5 3.6 3.09 1.58 6.84l3.8 2.98C6.32 7.02 8.93 4.99 12 4.99Z"
              />
            </svg>
            Sign in with Google
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
