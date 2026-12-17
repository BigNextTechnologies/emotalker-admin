import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff } from 'lucide-react';
import { loginErrorMessage, useAuth } from '@/auth/AuthProvider';
import { safeNext } from '@/auth/guards';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/common/Field';
import { PageLoader } from '@/components/common/States';
import { env } from '@/config/env';
import { Pill } from '@/components/common/Pill';

const schema = z.object({
  email: z.string().trim().min(1, 'Enter your email').email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
});
type Values = z.infer<typeof schema>;

export function LoginPage() {
  const { status, login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [show, setShow] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

  useEffect(() => {
    document.title = 'Sign in · EmoTalker Admin';
  }, []);

  if (status === 'loading') return <PageLoader />;
  if (status === 'authenticated') return <Navigate to={next} replace />;

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await login(v.email, v.password);
      navigate(next, { replace: true });
    } catch (e) {
      setFormError(loginErrorMessage(e));
    }
  });

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 size-[640px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand opacity-[.13] blur-[120px]" />
      <div className="relative w-full max-w-[420px] overflow-hidden rounded-card border border-line bg-surface shadow-card">
        <div aria-hidden className="h-1.5 bg-brand" />
        <div className="p-7 sm:p-9">
          <img src="/brand/emotalker-logo-stacked-dark.svg" alt="EmoTalker" className="mx-auto h-24 w-auto" />
          <div className="mt-6 text-center">
            <h1 className="font-display text-2xl font-extrabold">Admin sign in</h1>
            {env.envLabel && (
              <Pill tone={env.envLabel === 'PRODUCTION' ? 'rose' : 'lilac'} className="mt-2">
                {env.envLabel}
              </Pill>
            )}
          </div>
          <form onSubmit={onSubmit} noValidate className="mt-7 space-y-4">
            {formError && (
              <p role="alert" className="rounded-control border border-rose/40 bg-rose/[.12] px-3.5 py-2.5 text-sm font-semibold text-[#FFB3C1]">
                {formError}
              </p>
            )}
            <Field label="Email" error={errors.email?.message}>
              <Input type="email" autoComplete="username" autoFocus {...register('email')} />
            </Field>
            <Field
              label="Password"
              error={errors.password?.message}
              suffix={
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? 'Hide password' : 'Show password'}
                  aria-pressed={show}
                  className="inline-flex size-9 items-center justify-center rounded-[10px] text-soft hover:text-cream"
                >
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              }
            >
              <Input type={show ? 'text' : 'password'} autoComplete="current-password" className="pr-12" {...register('password')} />
            </Field>
            <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
              Sign in
            </Button>
          </form>
          <p className="mt-6 text-center text-xs text-mute">Forgot your password? Ask a super admin to reset it.</p>
        </div>
      </div>
    </main>
  );
}
