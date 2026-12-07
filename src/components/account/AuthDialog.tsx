import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { MailCheck } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useAccount, type AuthView } from '@/state/AccountState';
import { authRedirectUrl, isNetworkError, supabase } from '@/lib/supabase';
import { notify } from '@/lib/notify';
import { FormError, PasswordField, SubmitButton, TextField } from './fields';

const MIN_PASSWORD = 8;
const RESEND_WAIT = 60;

const TITLES: Record<AuthView, { title: string; description: string }> = {
  signIn: { title: 'Entrar', description: 'Use seu e-mail e senha para abrir Meus sorteios.' },
  signUp: { title: 'Criar conta', description: 'Salve listas que você sorteia sempre e use de novo com um clique.' },
  forgot: { title: 'Esqueci minha senha', description: 'Enviamos um link para você criar uma senha nova.' },
  newPassword: { title: 'Criar nova senha', description: 'Escolha a senha que você vai usar daqui para frente.' },
};

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/** Traduz os códigos de erro do Supabase Auth. Nenhuma mensagem em inglês chega ao usuário. */
function authMessage(error: unknown): string {
  if (isNetworkError(error)) return 'Sem conexão com o servidor. Verifique a internet e tente de novo.';
  const code = (error as { code?: string } | null)?.code;
  switch (code) {
    case 'invalid_credentials':
      return 'E-mail ou senha incorretos.';
    case 'email_not_confirmed':
      return 'Confirme seu e-mail antes de entrar. Procure a mensagem do Sorteiaê na caixa de entrada ou no spam.';
    case 'user_already_exists':
    case 'email_exists':
      return 'Este e-mail já tem uma conta. Entre ou recupere a senha.';
    case 'weak_password':
      return `Senha fraca. Use pelo menos ${MIN_PASSWORD} caracteres, misturando letras e números.`;
    case 'same_password':
      return 'A nova senha precisa ser diferente da atual.';
    case 'over_email_send_rate_limit':
      return 'Muitos e-mails enviados em pouco tempo. Aguarde alguns minutos e tente de novo.';
    case 'over_request_rate_limit':
      return 'Muitas tentativas seguidas. Aguarde alguns minutos.';
    case 'email_address_invalid':
      return 'Esse e-mail não parece válido.';
    case 'signup_disabled':
      return 'Novos cadastros estão desativados no momento.';
    case 'session_not_found':
    case 'session_expired':
      return 'Seu link expirou. Peça um novo em "Esqueci minha senha".';
    default:
      return 'Algo deu errado. Tente de novo em instantes.';
  }
}

export function AuthDialog() {
  const { auth, closeAuth } = useAccount();
  const view = auth?.view ?? 'signIn';
  const head = TITLES[view];

  return (
    <Dialog open={auth !== null} onOpenChange={(open) => !open && closeAuth()}>
      <DialogContent className="rounded-2xl sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold tracking-[-0.035em]">{head.title}</DialogTitle>
          <DialogDescription>{auth?.reason ?? head.description}</DialogDescription>
        </DialogHeader>
        {/* Cada tela começa limpa: trocar de tela desmonta o formulário anterior. */}
        <div key={view} className="animate-rise">
          {view === 'signIn' && <SignInForm />}
          {view === 'signUp' && <SignUpForm />}
          {view === 'forgot' && <ForgotForm />}
          {view === 'newPassword' && <NewPasswordForm />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function useForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReactNode>(null);
  const run = async (e: FormEvent, task: () => Promise<void>) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(authMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

function SwitchLink({ children, view }: { children: ReactNode; view: AuthView }) {
  const { setAuthView } = useAccount();
  return (
    <button
      type="button"
      className="rounded font-medium text-foreground underline decoration-border underline-offset-4 outline-none transition-colors hover:decoration-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      onClick={() => setAuthView(view)}
    >
      {children}
    </button>
  );
}

function SignInForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [unconfirmed, setUnconfirmed] = useState(false);
  const { busy, error, setError, run } = useForm();

  const submit = (e: FormEvent) =>
    run(e, async () => {
      setUnconfirmed(false);
      if (!isEmail(email)) return setError('Digite um e-mail válido.');
      if (!password) return setError('Digite sua senha.');
      const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setUnconfirmed(error.code === 'email_not_confirmed');
        throw error;
      }
      notify('Você entrou na sua conta.', 'success');
    });

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      <TextField label="E-mail" type="email" autoComplete="email" inputMode="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
      <div className="grid gap-1.5">
        <PasswordField label="Senha" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <div className="text-right text-[0.8125rem] text-muted-foreground">
          <SwitchLink view="forgot">Esqueci minha senha</SwitchLink>
        </div>
      </div>
      {error && <FormError>{error}</FormError>}
      {unconfirmed && <ResendConfirmation email={email.trim()} />}
      <SubmitButton busy={busy}>Entrar</SubmitButton>
      <p className="text-center text-sm text-muted-foreground">
        Ainda não tem conta? <SwitchLink view="signUp">Criar conta</SwitchLink>
      </p>
    </form>
  );
}

function SignUpForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { busy, error, setError, run } = useForm();

  const submit = (e: FormEvent) =>
    run(e, async () => {
      if (!isEmail(email)) return setError('Digite um e-mail válido.');
      if (password.length < MIN_PASSWORD) return setError(`A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
      const { data, error } = await supabase!.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: authRedirectUrl() },
      });
      if (error) throw error;
      // Com confirmação ligada, um e-mail já cadastrado volta sem identidades (e sem erro).
      if (data.user && data.user.identities?.length === 0) throw { code: 'user_already_exists' };
      if (data.session) notify('Conta criada. Bem-vindo ao Sorteiaê!', 'success');
      else setSentTo(email.trim());
    });

  if (sentTo) {
    return (
      <div className="grid justify-items-center gap-3 pt-1 text-center">
        <span className="grid size-12 place-items-center rounded-full bg-muted">
          <MailCheck className="size-5" aria-hidden />
        </span>
        <div className="grid gap-1">
          <p className="font-medium">Confirme seu e-mail</p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Enviamos um link para <span className="font-medium break-all text-foreground">{sentTo}</span>. Abra-o neste navegador para entrar.
          </p>
        </div>
        <ResendConfirmation email={sentTo} />
      </div>
    );
  }

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      <TextField label="E-mail" type="email" autoComplete="email" inputMode="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
      <PasswordField
        label="Senha"
        autoComplete="new-password"
        maxLength={72}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        hint={`Pelo menos ${MIN_PASSWORD} caracteres.`}
      />
      {error && <FormError>{error}</FormError>}
      <SubmitButton busy={busy}>Criar conta</SubmitButton>
      <p className="text-center text-xs leading-relaxed text-muted-foreground">
        Ao criar a conta, você concorda com os{' '}
        <a href="#/termos" className="underline underline-offset-4 hover:text-foreground">
          Termos de uso
        </a>{' '}
        e a{' '}
        <a href="#/privacidade" className="underline underline-offset-4 hover:text-foreground">
          Política de privacidade
        </a>
        .
      </p>
      <p className="text-center text-sm text-muted-foreground">
        Já tem conta? <SwitchLink view="signIn">Entrar</SwitchLink>
      </p>
    </form>
  );
}

function ResendConfirmation({ email }: { email: string }) {
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  const resend = async () => {
    setBusy(true);
    const { error } = await supabase!.auth.resend({ type: 'signup', email, options: { emailRedirectTo: authRedirectUrl() } });
    setBusy(false);
    if (error) return notify(authMessage(error), 'error');
    notify('E-mail reenviado. Confira também a pasta de spam.', 'success');
    setWait(RESEND_WAIT);
  };

  return (
    <Button type="button" variant="outline" className="h-10 rounded-full" disabled={busy || wait > 0 || !email} onClick={resend}>
      {wait > 0 ? <span className="tabular-nums">Reenviar em {wait}s</span> : 'Reenviar e-mail de confirmação'}
    </Button>
  );
}

function ForgotForm() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const { busy, error, setError, run } = useForm();

  const submit = (e: FormEvent) =>
    run(e, async () => {
      if (!isEmail(email)) return setError('Digite um e-mail válido.');
      const { error } = await supabase!.auth.resetPasswordForEmail(email.trim(), { redirectTo: authRedirectUrl() });
      if (error) throw error;
      setSent(true);
    });

  if (sent) {
    return (
      <div className="grid gap-4">
        <p className="rounded-xl bg-muted px-3.5 py-3 text-sm leading-relaxed" role="status">
          Se houver uma conta com esse e-mail, o link já está a caminho. Abra-o <strong className="font-medium">neste navegador</strong> para criar a senha nova.
        </p>
        <p className="text-center text-sm text-muted-foreground">
          Lembrou a senha? <SwitchLink view="signIn">Entrar</SwitchLink>
        </p>
      </div>
    );
  }

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      <TextField label="E-mail da conta" type="email" autoComplete="email" inputMode="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
      {error && <FormError>{error}</FormError>}
      <SubmitButton busy={busy}>Enviar link</SubmitButton>
      <p className="text-center text-sm text-muted-foreground">
        Lembrou a senha? <SwitchLink view="signIn">Entrar</SwitchLink>
      </p>
    </form>
  );
}

function NewPasswordForm() {
  const { closeAuth } = useAccount();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const { busy, error, setError, run } = useForm();

  const submit = (e: FormEvent) =>
    run(e, async () => {
      if (password.length < MIN_PASSWORD) return setError(`A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
      if (password !== confirm) return setError('As duas senhas precisam ser iguais.');
      const { error } = await supabase!.auth.updateUser({ password });
      if (error) throw error;
      notify('Senha alterada. Você já está na sua conta.', 'success');
      closeAuth();
    });

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      <PasswordField label="Nova senha" autoComplete="new-password" maxLength={72} autoFocus value={password} onChange={(e) => setPassword(e.target.value)} hint={`Pelo menos ${MIN_PASSWORD} caracteres.`} />
      <PasswordField label="Repita a nova senha" autoComplete="new-password" maxLength={72} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      {error && <FormError>{error}</FormError>}
      <SubmitButton busy={busy}>Salvar nova senha</SubmitButton>
    </form>
  );
}
