import { SESSION_STORAGE_KEY } from './supabase';

/** Data exibida nas páginas legais. Atualize sempre que mudar o texto delas. */
export const LEGAL = {
  updatedAt: '10/12/2026',
};

export type Route = 'home' | 'privacidade' | 'termos';

export function routeFromHash(hash: string): Route {
  if (hash.startsWith('#/privacidade')) return 'privacidade';
  if (hash.startsWith('#/termos')) return 'termos';
  return 'home';
}

/** Chaves que o Sorteiaê grava no navegador (inclui a sessão da conta, se houver). */
export const STORAGE_KEYS = [
  'sorteiae:estado:v1',
  'sorteiae:rodadas:v1',
  'sorteiae:tema',
  ...(SESSION_STORAGE_KEY ? [SESSION_STORAGE_KEY, `${SESSION_STORAGE_KEY}-code-verifier`] : []),
];
