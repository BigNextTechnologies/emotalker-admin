import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { KeyRound, Pencil, Plus, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { createAdmin, listAdmins, resetAdminPassword, updateAdmin, type AdminAccount } from '@/api/admins';
import { useAuth } from '@/auth/AuthProvider';
import { Can } from '@/auth/Can';
import { ROLES, roleLabel, type Role } from '@/auth/permissions';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DataTable } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { CopyButton } from '@/components/common/CopyButton';
import { Field } from '@/components/common/Field';
import { Pill } from '@/components/common/Pill';
import { RelativeTime } from '@/components/common/DateTime';
import { EmptyState } from '@/components/common/States';
import { applyServerErrors, toastError } from '@/lib/forms';
import { generatePassword } from '@/lib/password';

const ROLE_TONE: Record<Role, 'rose' | 'lilac' | 'lagoon' | 'marigold'> = {
  super_admin: 'rose',
  admin: 'lilac',
  support: 'lagoon',
  finance: 'marigold',
};

export function RolePill({ role }: { role: string }) {
  return <Pill tone={ROLE_TONE[role as Role] ?? 'mute'}>{roleLabel(role)}</Pill>;
}

const passwordSchema = z.string().min(8, 'At least 8 characters').max(128, 'At most 128 characters');

function PasswordInput({ value, onChange, onGenerate, invalid }: { value: string; onChange: (v: string) => void; onGenerate: () => void; invalid?: boolean }) {
  return (
    <div className="flex gap-2">
      <Input value={value} onChange={(e) => onChange(e.target.value)} autoComplete="new-password" spellCheck={false} className="font-mono" aria-invalid={invalid || undefined} aria-label="Password" />
      <Button type="button" size="icon" onClick={onGenerate} aria-label="Generate a strong password" title="Generate">
        <RefreshCw />
      </Button>
      <CopyButton value={value} label="Copy password" className="size-11" />
    </div>
  );
}

/** Shows a password once after create/reset. */
function ShowOnce({ email, password, onDone }: { email: string; password: string; onDone: () => void }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-soft">
        Send this password to <strong className="text-cream">{email}</strong> through a private channel. It won't be shown again.
      </p>
      <div className="flex items-center gap-2 rounded-control border border-marigold/40 bg-marigold/[.08] p-3">
        <code className="flex-1 break-all font-mono text-sm">{password}</code>
        <CopyButton value={password} label="Copy password" />
      </div>
      <DialogFooter>
        <Button variant="primary" onClick={onDone}>
          Done
        </Button>
      </DialogFooter>
    </div>
  );
}

const createSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(255),
  email: z.string().trim().email('Enter a valid email'),
  role: z.enum(ROLES),
  password: passwordSchema,
});
type CreateValues = z.infer<typeof createSchema>;

function CreateAdminDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const form = useForm<CreateValues>({ resolver: zodResolver(createSchema), defaultValues: { name: '', email: '', role: 'support', password: generatePassword() } });
  const { register, handleSubmit, setError, setValue, watch, reset, formState } = form;
  const close = () => {
    setCreated(null);
    reset({ name: '', email: '', role: 'support', password: generatePassword() });
    onOpenChange(false);
  };
  const onSubmit = handleSubmit(async (v) => {
    try {
      await createAdmin(v);
      await qc.invalidateQueries({ queryKey: ['admins'] });
      toast.success('Admin created.');
      setCreated({ email: v.email, password: v.password });
    } catch (e) {
      applyServerErrors(e, setError, ['name', 'email', 'role', 'password']);
    }
  });
  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : !formState.isSubmitting && close())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{created ? 'Admin created' : 'Create admin'}</DialogTitle>
          {!created && <DialogDescription>They sign in with this email and password. They can't change the password themselves yet.</DialogDescription>}
        </DialogHeader>
        {created ? (
          <ShowOnce {...created} onDone={close} />
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-4">
            {formState.errors.root?.server && (
              <p role="alert" className="rounded-control border border-rose/40 bg-rose/[.12] px-3 py-2 text-sm text-[#FFB3C1]">
                {formState.errors.root.server.message}
              </p>
            )}
            <Field label="Name" error={formState.errors.name?.message}>
              <Input {...register('name')} />
            </Field>
            <Field label="Email" error={formState.errors.email?.message}>
              <Input type="email" autoComplete="off" {...register('email')} />
            </Field>
            <Field label="Role" error={formState.errors.role?.message}>
              <Select value={watch('role')} onValueChange={(v) => setValue('role', v as Role)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {roleLabel(r)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="space-y-1.5">
              <p className="text-[13px] font-bold text-soft">Password</p>
              <PasswordInput
                value={watch('password')}
                onChange={(v) => setValue('password', v, { shouldValidate: formState.isSubmitted })}
                onGenerate={() => setValue('password', generatePassword(), { shouldValidate: true })}
                invalid={!!formState.errors.password}
              />
              {formState.errors.password && (
                <p role="alert" className="text-xs font-semibold text-[#FFB3C1]">
                  {formState.errors.password.message}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={close} disabled={formState.isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={formState.isSubmitting}>
                Create admin
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditAdminDialog({ admin, isSelf, open, onOpenChange }: { admin: AdminAccount; isSelf: boolean; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [role, setRole] = useState(admin.role);
  const [active, setActive] = useState(admin.is_active);
  const deactivating = admin.is_active && !active;
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setRole(admin.role);
          setActive(admin.is_active);
        }
        onOpenChange(o);
      }}
      title={`Edit ${admin.name}`}
      confirmLabel="Save changes"
      danger={deactivating}
      confirmDisabled={role === admin.role && active === admin.is_active}
      description={isSelf ? "You can't change your own role or switch yourself off." : 'Change role or switch the account on or off.'}
      onConfirm={async () => {
        try {
          await updateAdmin(admin.id, {
            ...(role !== admin.role ? { role } : {}),
            ...(active !== admin.is_active ? { is_active: active } : {}),
          });
          toast.success('Admin updated.');
          await qc.invalidateQueries({ queryKey: ['admins'] });
        } catch (e) {
          toastError(e, 'Update failed');
          throw e;
        }
      }}
    >
      <div className="space-y-4">
        <Field label="Role">
          <Select value={role} onValueChange={setRole} disabled={isSelf}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROLES.map((r) => (
                <SelectItem key={r} value={r}>
                  {roleLabel(r)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <div className="flex items-center justify-between gap-4 rounded-control border border-line px-4 py-3">
          <label htmlFor="admin-active" className="text-sm font-bold">
            Account active
          </label>
          <Switch id="admin-active" checked={active} onCheckedChange={setActive} disabled={isSelf} />
        </div>
        {deactivating && (
          <p role="alert" className="text-sm font-semibold text-[#FFB3C1]">
            Switching this account off signs {admin.name} out of every device straight away.
          </p>
        )}
      </div>
    </ConfirmDialog>
  );
}

function ResetPasswordDialog({ admin, open, onOpenChange }: { admin: AdminAccount; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [password, setPassword] = useState(generatePassword);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const close = () => {
    setDone(false);
    setError(null);
    setPassword(generatePassword());
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : !pending && close())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{done ? 'Password reset' : `Reset password for ${admin.name}`}</DialogTitle>
          {!done && <DialogDescription>This signs {admin.name} out everywhere. They'll need the new password to sign in.</DialogDescription>}
        </DialogHeader>
        {done ? (
          <ShowOnce email={admin.email} password={password} onDone={close} />
        ) : (
          <form
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              if (pending) return;
              const parsed = passwordSchema.safeParse(password);
              if (!parsed.success) {
                setError(parsed.error.issues[0]?.message ?? 'Invalid password');
                return;
              }
              setPending(true);
              try {
                const res = await resetAdminPassword(admin.id, { password });
                toast.success(res.message);
                setDone(true);
              } catch (err) {
                const fe = (err as { fieldErrors?: Record<string, string> }).fieldErrors?.password;
                setError(fe ?? null);
                if (!fe) toastError(err, 'Reset failed');
              } finally {
                setPending(false);
              }
            }}
          >
            <p className="mb-1.5 text-[13px] font-bold text-soft">New password</p>
            <PasswordInput value={password} onChange={setPassword} onGenerate={() => setPassword(generatePassword())} invalid={!!error} />
            {error && (
              <p role="alert" className="mt-1.5 text-xs font-semibold text-[#FFB3C1]">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={close} disabled={pending}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" loading={pending}>
                Reset password
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ActiveToggle({ admin, isSelf }: { admin: AdminAccount; isSelf: boolean }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState<null | boolean>(null);
  return (
    <>
      <Switch
        checked={admin.is_active}
        disabled={isSelf}
        aria-label={`${admin.name} active`}
        title={isSelf ? "You can't switch yourself off" : undefined}
        onClick={(e) => e.stopPropagation()}
        onCheckedChange={(v) => setConfirm(v)}
      />
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        danger={confirm === false}
        title={confirm ? `Switch ${admin.name} on?` : `Switch ${admin.name} off?`}
        confirmLabel={confirm ? 'Switch on' : 'Switch off'}
        description={confirm ? 'They can sign in again.' : 'They are signed out of every device straight away and cannot sign in until switched back on.'}
        onConfirm={async () => {
          try {
            await updateAdmin(admin.id, { is_active: !!confirm });
            toast.success(confirm ? 'Admin switched on.' : 'Admin switched off.');
            await qc.invalidateQueries({ queryKey: ['admins'] });
          } catch (e) {
            toastError(e, 'Update failed');
            throw e;
          }
        }}
      />
    </>
  );
}

function RowActions({ admin, isSelf }: { admin: AdminAccount; isSelf: boolean }) {
  const [dialog, setDialog] = useState<null | 'edit' | 'reset'>(null);
  return (
    <div className="flex justify-end gap-1">
      <Can permission="admins.update">
        <Button size="icon-sm" variant="subtle" aria-label={`Edit ${admin.name}`} onClick={() => setDialog('edit')}>
          <Pencil />
        </Button>
        <EditAdminDialog admin={admin} isSelf={isSelf} open={dialog === 'edit'} onOpenChange={(o) => !o && setDialog(null)} />
      </Can>
      <Can permission="admins.reset_password">
        <Button size="icon-sm" variant="subtle" aria-label={`Reset password for ${admin.name}`} onClick={() => setDialog('reset')}>
          <KeyRound />
        </Button>
        <ResetPasswordDialog admin={admin} open={dialog === 'reset'} onOpenChange={(o) => !o && setDialog(null)} />
      </Can>
    </div>
  );
}

export function AdminsPage() {
  const { me, can } = useAuth();
  const [creating, setCreating] = useState(false);
  const q = useQuery({ queryKey: ['admins'], queryFn: ({ signal }) => listAdmins(signal) });

  const columns: ColumnDef<AdminAccount, unknown>[] = [
    {
      id: 'name',
      header: 'Name',
      meta: { primary: true },
      cell: ({ row }) => (
        <span className="font-bold">
          {row.original.name}
          {row.original.id === me?.id && <span className="ml-2 text-xs font-semibold text-soft">(you)</span>}
        </span>
      ),
    },
    { id: 'email', header: 'Email', cell: ({ row }) => <span className="break-all text-soft">{row.original.email}</span> },
    { id: 'role', header: 'Role', cell: ({ row }) => <RolePill role={row.original.role} /> },
    { id: 'last', header: 'Last sign-in', cell: ({ row }) => <RelativeTime value={row.original.last_login_at} /> },
    {
      id: 'active',
      header: 'Active',
      cell: ({ row }) =>
        can('admins.update') ? <ActiveToggle admin={row.original} isSelf={row.original.id === me?.id} /> : <Pill tone={row.original.is_active ? 'lagoon' : 'mute'}>{row.original.is_active ? 'Active' : 'Off'}</Pill>,
    },
    { id: 'actions', header: () => <span className="sr-only">Actions</span>, meta: { label: 'Actions' }, cell: ({ row }) => <RowActions admin={row.original} isSelf={row.original.id === me?.id} /> },
  ];

  return (
    <>
      <PageHeader
        title="Admins"
        description="People who can sign in to this panel."
        actions={
          <Can permission="admins.create">
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus /> Create admin
            </Button>
          </Can>
        }
      />
      <Card>
        <DataTable
          caption="Admins"
          columns={columns}
          data={q.data}
          isLoading={q.isLoading}
          error={q.error}
          onRetry={() => q.refetch()}
          getRowId={(a) => a.id}
          empty={<EmptyState title="No admins" />}
        />
      </Card>
      <CreateAdminDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}
