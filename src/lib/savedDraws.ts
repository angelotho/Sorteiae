/**
 * "Meus sorteios": listas de nomes salvas na conta. Regras de nome e chamadas ao banco.
 * Guarda só a lista e as opções; o sorteio continua sendo feito no aparelho (random.ts).
 */
import { cleanName, nameKey } from './names';
import { isNetworkError, supabase } from './supabase';

export const MAX_SAVED_DRAWS = 50;
export const MAX_DRAW_NAME = 60;

/** Resumo exibido na lista (sem os nomes, que só são buscados ao usar). */
export interface SavedDrawSummary {
  id: string;
  name: string;
  count: number;
  winners: number;
  removeWinners: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface SavedDrawContent {
  names: string[];
  winners: number;
  removeWinners: boolean;
}

export type SavedDrawErrorKind = 'duplicate' | 'limit' | 'offline' | 'notFound' | 'unknown';

export class SavedDrawError extends Error {
  constructor(readonly kind: SavedDrawErrorKind, message: string) {
    super(message);
  }
}

const MESSAGES: Record<SavedDrawErrorKind, string> = {
  duplicate: 'Já existe um sorteio com esse nome.',
  limit: `Você chegou ao limite de ${MAX_SAVED_DRAWS} sorteios salvos. Exclua um antigo para salvar outro.`,
  offline: 'Sem conexão com o servidor. Verifique a internet e tente de novo.',
  notFound: 'Esse sorteio não existe mais. Ele pode ter sido excluído em outro aparelho.',
  unknown: 'Algo deu errado ao falar com o servidor. Tente de novo.',
};

function fail(error: unknown): never {
  const e = (error ?? {}) as { code?: string; hint?: string };
  const kind: SavedDrawErrorKind =
    e.code === '23505' ? 'duplicate'
    : e.hint === 'saved_draws_limit' ? 'limit'
    : e.code === 'PGRST116' ? 'notFound'
    : isNetworkError(error) ? 'offline'
    : 'unknown';
  throw new SavedDrawError(kind, MESSAGES[kind]);
}

function client() {
  if (!supabase) throw new SavedDrawError('unknown', 'Contas estão indisponíveis no momento.');
  return supabase;
}

/** Remove espaços extras; não corta (o limite é avisado, não aplicado em silêncio). */
export function cleanDrawName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function validateDrawName(raw: string): string | null {
  const name = cleanDrawName(raw);
  if (!name) return 'Dê um nome ao sorteio.';
  if (name.length > MAX_DRAW_NAME) return `Use até ${MAX_DRAW_NAME} caracteres.`;
  return null;
}

const SUMMARY = 'id, name, participant_count, winners, remove_winners, created_at, last_used_at';

interface SummaryRow {
  id: string;
  name: string;
  participant_count: number;
  winners: number;
  remove_winners: boolean;
  created_at: string;
  last_used_at: string | null;
}

function toSummary(r: SummaryRow): SavedDrawSummary {
  return {
    id: r.id,
    name: r.name,
    count: r.participant_count,
    winners: r.winners,
    removeWinners: r.remove_winners,
    createdAt: r.created_at,
    lastUsedAt: r.last_used_at,
  };
}

/** Mais recente primeiro: último uso ou, se nunca usado, criação. */
export function sortByRecent(list: SavedDrawSummary[]): SavedDrawSummary[] {
  const at = (d: SavedDrawSummary) => Date.parse(d.lastUsedAt ?? d.createdAt);
  return list.slice().sort((a, b) => at(b) - at(a));
}

export async function listSavedDraws(): Promise<SavedDrawSummary[]> {
  const { data, error } = await client().from('saved_draws').select(SUMMARY).limit(MAX_SAVED_DRAWS);
  if (error) fail(error);
  return sortByRecent((data as SummaryRow[]).map(toSummary));
}

export async function fetchSavedDraw(id: string): Promise<SavedDrawContent> {
  const { data, error } = await client().from('saved_draws').select('participants, winners, remove_winners').eq('id', id).single();
  if (error) fail(error);
  const row = data as { participants: string[]; winners: number; remove_winners: boolean };
  return {
    names: row.participants.map(cleanName).filter(Boolean),
    winners: row.winners,
    removeWinners: row.remove_winners,
  };
}

interface DrawInput {
  name: string;
  content: SavedDrawContent;
}

function contentColumns(c: SavedDrawContent) {
  return { participants: c.names, winners: Math.max(1, c.winners), remove_winners: c.removeWinners };
}

export async function createSavedDraw({ name, content }: DrawInput): Promise<SavedDrawSummary> {
  const clean = cleanDrawName(name);
  const { data, error } = await client()
    .from('saved_draws')
    .insert({ name: clean, name_key: nameKey(clean), ...contentColumns(content) })
    .select(SUMMARY)
    .single();
  if (error) fail(error);
  return toSummary(data as SummaryRow);
}

/** Substitui o sorteio que já tem esse nome (comparado sem maiúsculas e acentos). */
export async function replaceSavedDrawByName({ name, content }: DrawInput): Promise<SavedDrawSummary> {
  const clean = cleanDrawName(name);
  const { data, error } = await client()
    .from('saved_draws')
    .update({ name: clean, ...contentColumns(content) })
    .eq('name_key', nameKey(clean))
    .select(SUMMARY)
    .single();
  if (error) fail(error);
  return toSummary(data as SummaryRow);
}

export async function updateSavedDraw(id: string, content: SavedDrawContent): Promise<SavedDrawSummary> {
  const { data, error } = await client().from('saved_draws').update(contentColumns(content)).eq('id', id).select(SUMMARY).single();
  if (error) fail(error);
  return toSummary(data as SummaryRow);
}

export async function renameSavedDraw(id: string, name: string): Promise<SavedDrawSummary> {
  const clean = cleanDrawName(name);
  const { data, error } = await client()
    .from('saved_draws')
    .update({ name: clean, name_key: nameKey(clean) })
    .eq('id', id)
    .select(SUMMARY)
    .single();
  if (error) fail(error);
  return toSummary(data as SummaryRow);
}

export async function deleteSavedDraw(id: string): Promise<void> {
  const { error } = await client().from('saved_draws').delete().eq('id', id);
  if (error) fail(error);
}

/** Marca o uso (ordem da lista). Falhas aqui não incomodam o usuário. */
export async function markSavedDrawUsed(id: string, at: string): Promise<void> {
  await client().from('saved_draws').update({ last_used_at: at }).eq('id', id);
}
