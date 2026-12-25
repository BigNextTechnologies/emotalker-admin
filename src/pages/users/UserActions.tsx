import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Ban, Bell, Pencil, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { blockUser, deleteUser, unblockUser, updateUser, type UserDetail, type UserUpdate } from '@/api/users';
import { Can } from '@/auth/Can';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Field } from '@/components/common/Field';
import { LANGUAGES } from '@/lib/language';
import { applyServerErrors, toastError } from '@/lib/forms';

function useInvalidateUsers() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['users'] });
}

// ---- Edit ---------------------------------------------------------------

const editSchema = z.object({
  name: z.string().trim().min(1, 'Name cannot be blank').max(255, 'At most 255 characters'),
  language: z.enum(LANGUAGES.map((l) => l.code) as [string, ...string[]]),
  status: z.enum(['active', 'inactive']),
});
type EditValues = z.infer<typeof editSchema>;

function EditUserDialog({ user, open, onOpenChange }: { user: UserDetail; open: boolean; onOpenChange: (o: boolean) => void }) {
  const invalidate = useInvalidateUsers();
  const blocked = user.status === 'blocked';
  const initialStatus = user.status === 'inactive' ? 'inactive' : 'active';
  const form = useForm<EditValues>({
    resolver: zodResolver(editSchema),
    values: { name: user.name ?? '', language: user.preferred_language, status: initialStatus },
  });
  const { register, handleSubmit, setError, watch, setValue, formState } = form;

  const onSubmit = handleSubmit(async (v) => {
    const body: UserUpdate = {};
    if (v.name !== (user.name ?? '')) body.name = v.name;
    if (v.language !== user.preferred_language) body.language = v.language;
    if (!blocked && v.status !== initialStatus) body.status = v.status;
    if (Object.keys(body).length === 0) {
      onOpenChange(false);
      return;
    }
    try {
      const res = await updateUser(user.id, body);
      toast.success(res.message);
      await invalidate();
      onOpenChange(false);
    } catch (e) {
      applyServerErrors(e, setError, ['name', 'language', 'status']);
    }
  });

  const status = watch('status');
  return (
    <Dialog open={open} onOpenChange={(o) => !formState.isSubmitting && onOpenChange(o)}>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate>
          <DialogHeader>
            <DialogTitle>Edit user</DialogTitle>
            <DialogDescription>Only the name, language and active status can be changed here. Blocking has its own action.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {formState.errors.root?.server && (
              <p role="alert" className="rounded-control border border-rose/40 bg-rose/[.12] px-3 py-2 text-sm text-[#FFB3C1]">
                {formState.errors.root.server.message}
              </p>
            )}
            <Field label="Name" error={formState.errors.name?.message}>
              <Input {...register('name')} />
            </Field>
            <Field label="Language" error={formState.errors.language?.message}>
              <Select value={watch('language')} onValueChange={(v) => setValue('language', v, { shouldDirty: true })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map((l) => (
                    <SelectItem key={l.code} value={l.code}>
                      {l.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field
              label="Status"
              error={formState.errors.status?.message}
              hint={blocked ? 'This user is blocked. Use Unblock to restore the account.' : 'Changing the status signs the user out of the app.'}
            >
              <Select value={status} onValueChange={(v) => setValue('status', v as EditValues['status'], { shouldDirty: true })} disabled={blocked}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={formState.isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={formState.isSubmitting}>
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---- Block ----------------------------------------------------------------

export const blockSchema = z.object({
  reason: z.string().trim().min(1, 'Give a reason for blocking').max(1000, 'At most 1000 characters'),
});
type BlockValues = z.infer<typeof blockSchema>;

export function BlockUserDialog({ user, open, onOpenChange }: { user: Pick<UserDetail, 'id' | 'name' | 'email'>; open: boolean; onOpenChange: (o: boolean) => void }) {
  const invalidate = useInvalidateUsers();
  const { register, handleSubmit, setError, reset, watch, formState } = useForm<BlockValues>({
    resolver: zodResolver(blockSchema),
    defaultValues: { reason: '' },
  });
  const onSubmit = handleSubmit(async (v) => {
    try {
      const res = await blockUser(user.id, { reason: v.reason });
      toast.success(res.message);
      await invalidate();
      reset();
      onOpenChange(false);
    } catch (e) {
      applyServerErrors(e, setError, ['reason']);
    }
  });
  const len = watch('reason').length;
  return (
    <Dialog open={open} onOpenChange={(o) => !formState.isSubmitting && onOpenChange(o)}>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate>
          <DialogHeader>
            <DialogTitle>Block {user.name || user.email}?</DialogTitle>
            <DialogDescription>
              They will be signed out of the app on every device and can't sign in until someone unblocks them. The reason is saved in the audit log.
            </DialogDescription>
          </DialogHeader>
          {formState.errors.root?.server && (
            <p role="alert" className="mb-3 rounded-control border border-rose/40 bg-rose/[.12] px-3 py-2 text-sm text-[#FFB3C1]">
              {formState.errors.root.server.message}
            </p>
          )}
          <Field label="Reason" error={formState.errors.reason?.message} hint={`${len}/1000`}>
            <Textarea {...register('reason')} maxLength={1000} placeholder="What did they do?" />
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={formState.isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={formState.isSubmitting}>
              Block user
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---- Delete ---------------------------------------------------------------

export function DeleteUserDialog({ user, open, onOpenChange }: { user: Pick<UserDetail, 'id' | 'name' | 'email'>; open: boolean; onOpenChange: (o: boolean) => void }) {
  const invalidate = useInvalidateUsers();
  const navigate = useNavigate();
  const [typed, setTyped] = useState('');
  const matches = typed.trim().toLowerCase() === user.email.toLowerCase();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setTyped('');
        onOpenChange(o);
      }}
      danger
      title="Delete this user?"
      confirmLabel="Delete user"
      confirmDisabled={!matches}
      description={
        <div className="space-y-2">
          <p>
            This anonymises <strong className="text-cream">{user.name || user.email}</strong>: their name, email, phone, photo and profile are wiped and they are signed out everywhere. Wallet,
            call and transaction records are kept.
          </p>
          <p className="font-bold text-cream">This cannot be undone from the panel.</p>
        </div>
      }
      onConfirm={async () => {
        try {
          const res = await deleteUser(user.id);
          toast.success(res.message);
          await invalidate();
          navigate('/users');
        } catch (e) {
          toastError(e, 'Delete failed');
          throw e;
        }
      }}
    >
      <Field label={<>Type the user's email to confirm</>} hint={user.email}>
        <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} placeholder={user.email} />
      </Field>
    </ConfirmDialog>
  );
}

// ---- Action bar -----------------------------------------------------------

export function UserActions({ user }: { user: UserDetail }) {
  const [dialog, setDialog] = useState<null | 'edit' | 'block' | 'unblock' | 'delete'>(null);
  const invalidate = useInvalidateUsers();
  const unblock = useMutation({ mutationFn: () => unblockUser(user.id) });
  if (user.status === 'deleted') return null;
  const close = (o: boolean) => !o && setDialog(null);

  return (
    <div className="flex flex-wrap gap-2">
      <Can permission="notifications.send">
        <Button size="sm" asChild>
          <Link to={`/notifications?user=${user.id}`}>
            <Bell /> Notify
          </Link>
        </Button>
      </Can>
      <Can permission="users.update">
        <Button size="sm" onClick={() => setDialog('edit')}>
          <Pencil /> Edit
        </Button>
        <EditUserDialog user={user} open={dialog === 'edit'} onOpenChange={close} />
      </Can>
      <Can permission="users.block">
        {user.status === 'blocked' ? (
          <Button size="sm" onClick={() => setDialog('unblock')}>
            <ShieldCheck /> Unblock
          </Button>
        ) : (
          <Button size="sm" onClick={() => setDialog('block')}>
            <Ban /> Block
          </Button>
        )}
        <BlockUserDialog user={user} open={dialog === 'block'} onOpenChange={close} />
        <ConfirmDialog
          open={dialog === 'unblock'}
          onOpenChange={close}
          title="Unblock this user?"
          confirmLabel="Unblock"
          description="Their account becomes active again. They'll need to sign in again in the app."
          onConfirm={async () => {
            try {
              const res = await unblock.mutateAsync();
              toast.success(res.message);
              await invalidate();
            } catch (e) {
              toastError(e, 'Unblock failed');
              throw e;
            }
          }}
        />
      </Can>
      <Can permission="users.delete">
        <Button size="sm" variant="subtle" className="text-[#FFB3C1]" onClick={() => setDialog('delete')}>
          <Trash2 /> Delete
        </Button>
        <DeleteUserDialog user={user} open={dialog === 'delete'} onOpenChange={close} />
      </Can>
    </div>
  );
}
