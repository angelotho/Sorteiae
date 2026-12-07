import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface FieldProps extends Omit<ComponentProps<'input'>, 'id'> {
  label: string;
  hint?: ReactNode;
  /** Mensagem de erro deste campo: liga `aria-invalid` e é lida pelo leitor de tela. */
  error?: string | null;
}

export const fieldClass = 'h-11 rounded-xl bg-background px-3.5 text-base shadow-none md:text-[15px]';

export function TextField({ label, hint, error, className, ...props }: FieldProps) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-invalid={error ? true : undefined} aria-describedby={hint || error ? `${id}-desc` : undefined} className={cn(fieldClass, className)} {...props} />
      <FieldNote id={`${id}-desc`} hint={hint} error={error} />
    </div>
  );
}

export function PasswordField({ label, hint, error, ...props }: FieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? 'text' : 'password'}
          aria-invalid={error ? true : undefined}
          aria-describedby={hint || error ? `${id}-desc` : undefined}
          className={cn(fieldClass, 'pr-12')}
          {...props}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute top-1/2 right-1 size-9 -translate-y-1/2 rounded-lg text-muted-foreground"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
          aria-pressed={visible}
        >
          {visible ? <EyeOff /> : <Eye />}
        </Button>
      </div>
      <FieldNote id={`${id}-desc`} hint={hint} error={error} />
    </div>
  );
}

function FieldNote({ id, hint, error }: { id: string; hint?: ReactNode; error?: string | null }) {
  if (!hint && !error) return null;
  return (
    <p id={id} className={cn('text-xs leading-relaxed', error ? 'text-destructive' : 'text-muted-foreground')}>
      {error ?? hint}
    </p>
  );
}

/** Erro geral do formulário (não ligado a um campo). */
export function FormError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-xl bg-destructive/8 px-3.5 py-2.5 text-sm leading-relaxed text-destructive animate-rise">
      {children}
    </p>
  );
}

export function SubmitButton({ busy, disabled, children, className, ...props }: ComponentProps<typeof Button> & { busy: boolean }) {
  return (
    <Button type="submit" className={cn('h-11 w-full rounded-full text-[15px]', className)} disabled={busy || disabled} aria-busy={busy} {...props}>
      {busy && <Loader2 className="animate-spin" />}
      {children}
    </Button>
  );
}
