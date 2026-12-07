/**
 * Cliente do Supabase (contas e "Meus sorteios"). Nada aqui participa do sorteio:
 * o servidor só guarda listas de nomes. Sem as variáveis de ambiente, exporta `null`
 * e a interface de conta simplesmente não aparece.
 */
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabase = url && key
  ? createClient(url, key, {
      auth: {
        // PKCE devolve `?code=` na query; o fluxo implícito usaria o hash, que é das rotas (#/termos).
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

/** Chave em que o Supabase guarda a sessão no navegador (citada na Política de Privacidade). */
export const SESSION_STORAGE_KEY = url ? `sb-${new URL(url).hostname.split('.')[0]}-auth-token` : null;

/** Endereço para onde os links dos e-mails (confirmação e nova senha) devem voltar. */
export function authRedirectUrl(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

/** Falha de rede (sem internet, projeto pausado, bloqueio do navegador). */
export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!error || typeof error !== 'object') return false;
  const e = error as { name?: string; message?: string; status?: number };
  return e.name === 'AuthRetryableFetchError' || e.status === 0 || /fetch|network|load failed/i.test(e.message ?? '');
}
