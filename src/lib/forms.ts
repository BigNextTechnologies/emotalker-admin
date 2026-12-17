import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { toast } from 'sonner';
import { errorMessage, isApiError } from '@/api/errors';

/**
 * Maps a FastAPI 422 onto react-hook-form fields. Errors on unknown fields (or none) go to
 * `root.server`. Returns true when at least one field got an error.
 */
export function applyServerErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, fields: readonly string[]): boolean {
  if (!isApiError(error)) {
    setError('root.server' as Path<T>, { message: errorMessage(error) });
    return false;
  }
  let mapped = false;
  for (const [field, message] of Object.entries(error.fieldErrors)) {
    if (fields.includes(field)) {
      setError(field as Path<T>, { type: 'server', message });
      mapped = true;
    }
  }
  if (!mapped) setError('root.server' as Path<T>, { message: error.message });
  return mapped;
}

/** Toast for a failed mutation, with retry hints for rate limits and conflicts. */
export function toastError(error: unknown, fallback?: string) {
  if (isApiError(error)) {
    if (error.status === 429) {
      toast.error(`Too many requests. Try again in ${error.retryAfterSeconds ?? 60} seconds.`);
      return;
    }
    if (error.status === 403) {
      toast.error("You don't have access to do this.");
      return;
    }
  }
  toast.error(fallback ? `${fallback}: ${errorMessage(error)}` : errorMessage(error));
}
