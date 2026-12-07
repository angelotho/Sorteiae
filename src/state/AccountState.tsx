/**
 * Conta opcional: sessão do Supabase, diálogos de conta e cache de "Meus sorteios".
 * Nada aqui toca no sorteio; só preenche a lista local quando o usuário usa um sorteio salvo.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isNetworkError, supabase } from '../lib/supabase';
import { listSavedDraws, sortByRecent, SavedDrawError, type SavedDrawSummary } from '../lib/savedDraws';
import { notify } from '../lib/notify';
import { useApp } from './AppState';

export type AuthView = 'signIn' | 'signUp' | 'forgot' | 'newPassword';
export type AccountStatus = 'loading' | 'signedOut' | 'signedIn';

interface AuthDialogState {
  view: AuthView;
  /** Por que o diálogo abriu (ex.: tentar salvar sem conta). */
  reason: string | null;
}

interface DrawsState {
  list: SavedDrawSummary[] | null;
  loading: boolean;
  error: string | null;
}

interface AccountValue {
  /** Falso quando o app foi publicado sem as variáveis do Supabase. */
  enabled: boolean;
  status: AccountStatus;
  email: string | null;
  auth: AuthDialogState | null;
  openAuth: (view: AuthView, options?: { reason?: string; thenSave?: boolean }) => void;
  setAuthView: (view: AuthView) => void;
  closeAuth: () => void;
  savedOpen: boolean;
  setSavedOpen: (open: boolean) => void;
  saveOpen: boolean;
  /** Abre "Salvar sorteio" ou, sem conta, pede para entrar e depois abre. */
  requestSave: () => void;
  setSaveOpen: (open: boolean) => void;
  draws: DrawsState;
  refreshDraws: () => Promise<void>;
  putDraw: (draw: SavedDrawSummary) => void;
  dropDraw: (id: string) => void;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<boolean>;
}

const AccountContext = createContext<AccountValue | null>(null);

export function useAccount(): AccountValue {
  const ctx = useContext(AccountContext);
  if (!ctx) throw new Error('useAccount fora do AccountProvider');
  return ctx;
}

const EMPTY_DRAWS: DrawsState = { list: null, loading: false, error: null };

/** Remove `?code=` / `?error=` deixados pelos links de e-mail, preservando a rota (#/...). */
function cleanAuthParams(): { hadCode: boolean; hadError: boolean } {
  const url = new URL(window.location.href);
  const hadCode = url.searchParams.has('code');
  const hadError = url.searchParams.has('error') || url.searchParams.has('error_description');
  if (hadCode || hadError) {
    ['code', 'error', 'error_code', 'error_description', 'type'].forEach((k) => url.searchParams.delete(k));
    window.history.replaceState(window.history.state, '', url.toString());
  }
  return { hadCode, hadError };
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const { state, dispatch } = useApp();
  const [status, setStatus] = useState<AccountStatus>(supabase ? 'loading' : 'signedOut');
  const [email, setEmail] = useState<string | null>(null);
  const [auth, setAuth] = useState<AuthDialogState | null>(null);
  const [savedOpen, setSavedOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [draws, setDraws] = useState<DrawsState>(EMPTY_DRAWS);
  const userId = useRef<string | null>(null);
  const saveAfterAuth = useRef(false);
  const linkedRef = useRef(state.linkedDraw);
  linkedRef.current = state.linkedDraw;

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const id = session?.user.id ?? null;
      if (id !== userId.current) {
        // Outra pessoa (ou ninguém): o cache e o vínculo eram da conta anterior.
        if (userId.current !== null) dispatch({ type: 'linkDraw', draw: null });
        userId.current = id;
        setDraws(EMPTY_DRAWS);
      }
      setEmail(session?.user.email ?? null);
      setStatus(session ? 'signedIn' : 'signedOut');
      if (event === 'PASSWORD_RECOVERY') setAuth({ view: 'newPassword', reason: null });
    });

    // Links de confirmação/nova senha abertos em outro navegador, expirados ou já usados.
    supabase.auth.getSession().then(({ data: { session } }) => {
      const { hadCode, hadError } = cleanAuthParams();
      if (hadError || (hadCode && !session)) {
        notify('Esse link expirou, já foi usado ou foi aberto em outro navegador. Entre com seu e-mail e senha.', 'error');
        setAuth({ view: 'signIn', reason: null });
      } else if (hadCode && session) {
        notify('Tudo certo, você entrou na sua conta.', 'success');
      }
    });

    return () => data.subscription.unsubscribe();
  }, [dispatch]);

  // Ao entrar, fecha o diálogo (menos a tela de nova senha). Quem tentou salvar sem conta
  // volta direto para "Salvar sorteio".
  useEffect(() => {
    if (status !== 'signedIn') return;
    setAuth((a) => (a?.view === 'newPassword' ? a : null));
    if (!saveAfterAuth.current) return;
    saveAfterAuth.current = false;
    setSaveOpen(true);
  }, [status]);

  const openAuth = useCallback<AccountValue['openAuth']>((view, options) => {
    saveAfterAuth.current = options?.thenSave ?? false;
    setAuth({ view, reason: options?.reason ?? null });
  }, []);

  const setAuthView = useCallback((view: AuthView) => setAuth((a) => (a ? { ...a, view } : { view, reason: null })), []);
  const closeAuth = useCallback(() => {
    saveAfterAuth.current = false;
    setAuth(null);
  }, []);

  const requestSave = useCallback(() => {
    if (status === 'signedIn') setSaveOpen(true);
    else openAuth('signUp', { reason: 'Crie uma conta grátis para salvar este sorteio e usar de novo quando quiser.', thenSave: true });
  }, [status, openAuth]);

  const refreshDraws = useCallback(async () => {
    setDraws((d) => ({ ...d, loading: true, error: null }));
    try {
      const list = await listSavedDraws();
      setDraws({ list, loading: false, error: null });
      const linked = linkedRef.current;
      if (linked && !list.some((d) => d.id === linked.id)) dispatch({ type: 'linkDraw', draw: null });
    } catch (e) {
      const message = e instanceof SavedDrawError ? e.message : 'Não foi possível carregar seus sorteios.';
      setDraws((d) => ({ ...d, loading: false, error: message }));
    }
  }, [dispatch]);

  const putDraw = useCallback((draw: SavedDrawSummary) => {
    setDraws((d) => (d.list ? { ...d, list: sortByRecent([draw, ...d.list.filter((x) => x.id !== draw.id)]) } : d));
  }, []);

  const dropDraw = useCallback(
    (id: string) => {
      setDraws((d) => (d.list ? { ...d, list: d.list.filter((x) => x.id !== id) } : d));
      if (linkedRef.current?.id === id) dispatch({ type: 'linkDraw', draw: null });
    },
    [dispatch],
  );

  const signOut = useCallback(async () => {
    if (!supabase) return;
    // `local` apaga a sessão deste aparelho antes de chamar o servidor: sai mesmo sem internet.
    await supabase.auth.signOut({ scope: 'local' });
    setSavedOpen(false);
    notify('Você saiu da sua conta. A lista e o histórico continuam neste aparelho.');
  }, []);

  const deleteAccount = useCallback(async () => {
    if (!supabase) return false;
    const { error } = await supabase.rpc('delete_own_account');
    if (error) {
      notify(isNetworkError(error) ? 'Sem conexão. A conta não foi excluída.' : 'Não foi possível excluir a conta. Tente de novo.', 'error');
      return false;
    }
    // A conta já não existe no servidor; basta esquecer a sessão local.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    setSavedOpen(false);
    notify('Conta excluída, com todos os sorteios salvos.', 'success');
    return true;
  }, []);

  const value = useMemo<AccountValue>(
    () => ({
      enabled: supabase !== null,
      status,
      email,
      auth,
      openAuth,
      setAuthView,
      closeAuth,
      savedOpen,
      setSavedOpen,
      saveOpen,
      requestSave,
      setSaveOpen,
      draws,
      refreshDraws,
      putDraw,
      dropDraw,
      signOut,
      deleteAccount,
    }),
    [status, email, auth, openAuth, setAuthView, closeAuth, savedOpen, saveOpen, requestSave, draws, refreshDraws, putDraw, dropDraw, signOut, deleteAccount],
  );

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
