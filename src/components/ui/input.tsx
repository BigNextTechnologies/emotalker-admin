import { forwardRef, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const base =
  'w-full rounded-control border border-line bg-night/60 px-3.5 text-[15px] text-cream transition-colors placeholder:text-mute hover:border-soft/40 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-rose';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(base, 'min-h-11', className)} {...props} />
));
Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} className={cn(base, 'min-h-24 py-2.5', className)} {...props} />,
);
Textarea.displayName = 'Textarea';
