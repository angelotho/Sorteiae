/**
 * Persistência local. Tudo é validado na leitura: dados ausentes, corrompidos ou de
 * outra versão caem para o padrão, campo a campo, sem derrubar a aplicação.
 */
import type { AppState, DrawResult, LinkedDraw, Mode, NamesConfig, NumbersConfig, Participant, PendingDraw, ResultItem, RoundSnapshot, Segment } from '../types';
import { MAX_PARTICIPANTS, cleanName } from '../lib/names';
import { randomId } from '../lib/random';
import { HISTORY_LIMIT, fitClosedRounds, initialState, keepVisibleRounds } from './reducer';

const STATE_KEY = 'sorteiae:estado:v1';
/** Cópias das rodadas encerradas ficam à parte: o estado principal é gravado a cada tecla. */
export const ROUNDS_KEY = 'sorteiae:rodadas:v1';

type Json = Record<string, unknown>;

const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isInt = (v: unknown): v is number => Number.isSafeInteger(v);
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isMode = (v: unknown): v is Mode => v === 'names' || v === 'numbers';
const isLayout = (v: unknown): v is 'sequential' | 'bulk' => v === 'sequential' || v === 'bulk';

function readParticipants(v: unknown): Participant[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: Participant[] = [];
  for (const p of v) {
    if (!isObj(p) || !isStr(p.id) || !isStr(p.name) || seen.has(p.id)) continue;
    const name = cleanName(p.name);
    if (!name) continue;
    seen.add(p.id);
    out.push({ id: p.id, name });
    if (out.length >= MAX_PARTICIPANTS) break;
  }
  return out;
}

function readItems(v: unknown): ResultItem[] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  const items: ResultItem[] = [];
  for (const i of v) {
    if (!isObj(i) || !isStr(i.label)) return null;
    items.push({
      label: i.label,
      participantId: isStr(i.participantId) ? i.participantId : undefined,
      value: isInt(i.value) ? i.value : undefined,
    });
  }
  return items;
}

function readResult(v: unknown): DrawResult | null {
  if (!isObj(v)) return null;
  const items = readItems(v.items);
  if (!items || !isStr(v.id) || !isMode(v.kind) || !isInt(v.order) || !isNum(v.at)) return null;
  return {
    id: v.id,
    kind: v.kind,
    order: v.order,
    at: v.at,
    items,
    replacement: isBool(v.replacement) ? v.replacement : false,
    poolSize: isInt(v.poolSize) ? v.poolSize : 0,
    poolLabel: isStr(v.poolLabel) ? v.poolLabel : '',
    round: isInt(v.round) ? v.round : 1,
    roundId: isStr(v.roundId) ? v.roundId : undefined,
    layout: isLayout(v.layout) ? v.layout : items.length > 5 ? 'bulk' : 'sequential',
    decision: v.decision === 'kept' || v.decision === 'removed' ? v.decision : null,
  };
}

function readPending(v: unknown): PendingDraw | null {
  if (!isObj(v)) return null;
  const items = readItems(v.items);
  if (!items || !isStr(v.id) || !isMode(v.kind) || !isNum(v.startedAt) || !isNum(v.total) || !isLayout(v.layout)) return null;
  if (!Array.isArray(v.segments) || !Array.isArray(v.reels)) return null;
  const segments: Segment[] = [];
  for (const s of v.segments) {
    if (!isObj(s) || !isNum(s.start) || !isNum(s.end)) return null;
    segments.push({ start: s.start, end: s.end });
  }
  const reels: string[][] = [];
  for (const r of v.reels) {
    if (!Array.isArray(r) || !r.every(isStr)) return null;
    reels.push(r as string[]);
  }
  if (segments.length === 0 || reels.length !== segments.length) return null;
  return {
    id: v.id,
    kind: v.kind,
    // Relógio do sistema voltou no tempo? Não deixamos o sorteio "travado" no futuro.
    startedAt: Math.min(v.startedAt, Date.now()),
    total: v.total,
    reduced: isBool(v.reduced) ? v.reduced : false,
    layout: v.layout,
    segments,
    reels,
    items,
    replacement: isBool(v.replacement) ? v.replacement : false,
    poolSize: isInt(v.poolSize) ? v.poolSize : 0,
    poolLabel: isStr(v.poolLabel) ? v.poolLabel : '',
    round: isInt(v.round) ? v.round : 1,
    roundId: isStr(v.roundId) ? v.roundId : undefined,
  };
}

function readNames(v: unknown): NamesConfig {
  const d = initialState.names;
  const o = isObj(v) ? v : {};
  return {
    winners: isInt(o.winners) && o.winners >= 1 ? Math.min(o.winners, MAX_PARTICIPANTS) : d.winners,
    removeWinners: isBool(o.removeWinners) ? o.removeWinners : d.removeWinners,
  };
}

function readNumbers(v: unknown): NumbersConfig {
  const d = initialState.numbers;
  const o = isObj(v) ? v : {};
  return {
    min: isStr(o.min) ? o.min.slice(0, 24) : d.min,
    max: isStr(o.max) ? o.max.slice(0, 24) : d.max,
    count: isStr(o.count) ? o.count.slice(0, 8) : d.count,
    allowRepeat: isBool(o.allowRepeat) ? o.allowRepeat : d.allowRepeat,
  };
}

function readLinkedDraw(v: unknown): LinkedDraw | null {
  return isObj(v) && isStr(v.id) && isStr(v.name) ? { id: v.id, name: v.name.slice(0, 60) } : null;
}

const isRound = (v: unknown): v is number => isInt(v) && v >= 1;

function readSnapshot(v: unknown): RoundSnapshot | null {
  if (!isObj(v) || !isMode(v.kind) || !isStr(v.roundId) || !isRound(v.round)) return null;
  const closedAt = isNum(v.closedAt) ? v.closedAt : 0;
  let snap: RoundSnapshot;
  if (v.kind === 'names') {
    const participants = readParticipants(v.participants);
    if (participants.length === 0) return null;
    const ids = new Set(participants.map((p) => p.id));
    snap = {
      kind: 'names',
      roundId: v.roundId,
      round: v.round,
      closedAt,
      size: 0,
      participants,
      names: readNames(v.names),
      drawnIds: Array.isArray(v.drawnIds) ? v.drawnIds.filter((id): id is string => isStr(id) && ids.has(id)) : [],
      keptDuplicates: isStr(v.keptDuplicates) ? v.keptDuplicates : null,
      linkedDraw: readLinkedDraw(v.linkedDraw),
    };
  } else {
    snap = {
      kind: 'numbers',
      roundId: v.roundId,
      round: v.round,
      closedAt,
      size: 0,
      numbers: readNumbers(v.numbers),
      drawn: Array.isArray(v.drawn) ? v.drawn.filter(isInt) : [],
    };
  }
  return { ...snap, size: JSON.stringify(snap).length };
}

function loadClosedRounds(history: DrawResult[]): RoundSnapshot[] {
  try {
    const text = localStorage.getItem(ROUNDS_KEY);
    if (!text) return [];
    const raw: unknown = JSON.parse(text);
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const rounds = raw.map(readSnapshot).filter((r): r is RoundSnapshot => {
      if (!r || seen.has(r.roundId)) return false;
      seen.add(r.roundId);
      return true;
    });
    return fitClosedRounds(keepVisibleRounds(rounds, history));
  } catch {
    return [];
  }
}

/** Maior número de rodada já visto no modo (dados antigos não tinham o contador). */
function maxRound(kind: Mode, current: number, history: DrawResult[], rounds: RoundSnapshot[], stored: unknown): number {
  let max = Math.max(current, isRound(stored) ? stored : 1);
  for (const h of history) if (h.kind === kind && h.round > max) max = h.round;
  for (const r of rounds) if (r.kind === kind && r.round > max) max = r.round;
  return max;
}

function sanitize(raw: Json): AppState {
  const d = initialState;
  const namesRound = isObj(raw.namesRound) ? raw.namesRound : {};
  const numbersRound = isObj(raw.numbersRound) ? raw.numbersRound : {};
  const roundSeq = isObj(raw.roundSeq) ? raw.roundSeq : {};
  const participants = readParticipants(raw.participants);
  const ids = new Set(participants.map((p) => p.id));
  const history = Array.isArray(raw.history)
    ? raw.history.map(readResult).filter((r): r is DrawResult => r !== null).slice(0, HISTORY_LIMIT)
    : [];
  const closedRounds = loadClosedRounds(history);
  const namesNumber = isRound(namesRound.round) ? namesRound.round : 1;
  const numbersNumber = isRound(numbersRound.round) ? numbersRound.round : 1;
  const current = new Set([namesRound.roundId, numbersRound.roundId]);

  return {
    mode: isMode(raw.mode) ? raw.mode : d.mode,
    participants,
    names: readNames(raw.names),
    numbers: readNumbers(raw.numbers),
    namesRound: {
      roundId: isStr(namesRound.roundId) ? namesRound.roundId : randomId(),
      round: namesNumber,
      drawnIds: Array.isArray(namesRound.drawnIds) ? namesRound.drawnIds.filter((id): id is string => isStr(id) && ids.has(id)) : [],
    },
    numbersRound: {
      roundId: isStr(numbersRound.roundId) ? numbersRound.roundId : randomId(),
      round: numbersNumber,
      drawn: Array.isArray(numbersRound.drawn) ? numbersRound.drawn.filter(isInt) : [],
    },
    roundSeq: {
      names: maxRound('names', namesNumber, history, closedRounds, roundSeq.names),
      numbers: maxRound('numbers', numbersNumber, history, closedRounds, roundSeq.numbers),
    },
    // Uma rodada atual nunca aparece também como encerrada.
    closedRounds: closedRounds.filter((r) => !current.has(r.roundId)),
    history,
    drawCounter: isInt(raw.drawCounter) && raw.drawCounter >= 0 ? raw.drawCounter : history[0]?.order ?? 0,
    pending: readPending(raw.pending),
    result: readResult(raw.result),
    keptDuplicates: isStr(raw.keptDuplicates) ? raw.keptDuplicates : null,
    linkedDraw: participants.length > 0 ? readLinkedDraw(raw.linkedDraw) : null,
  };
}

export interface LoadedState {
  state: AppState;
  notice: string | null;
}

export function loadState(): LoadedState {
  let text: string | null;
  try {
    text = localStorage.getItem(STATE_KEY);
  } catch {
    return {
      state: initialState,
      notice: 'O armazenamento do navegador está bloqueado. Você pode sortear normalmente, mas nada será salvo ao recarregar.',
    };
  }
  if (!text) return { state: initialState, notice: null };
  try {
    const raw: unknown = JSON.parse(text);
    if (!isObj(raw)) throw new Error('formato');
    return { state: sanitize(raw), notice: null };
  } catch {
    return { state: initialState, notice: 'Os dados salvos estavam danificados e foram reiniciados.' };
  }
}

export function saveState(state: AppState): boolean {
  try {
    // As rodadas encerradas vão para a própria chave (saveClosedRounds).
    localStorage.setItem(STATE_KEY, JSON.stringify({ ...state, closedRounds: undefined }));
    return true;
  } catch {
    return false;
  }
}

/** Grava as cópias; sem espaço, descarta as mais antigas até caber. */
export function saveClosedRounds(rounds: RoundSnapshot[]): void {
  for (let n = rounds.length; n >= 0; n--) {
    try {
      if (n === 0) localStorage.removeItem(ROUNDS_KEY);
      else localStorage.setItem(ROUNDS_KEY, JSON.stringify(rounds.slice(0, n)));
      return;
    } catch {
      /* tenta com uma a menos */
    }
  }
}

export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* armazenamento indisponível: preferência vale só nesta sessão */
  }
}
