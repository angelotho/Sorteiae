import type { AppState, DrawResult, LinkedDraw, Mode, NamesConfig, NumbersConfig, Participant, PendingDraw, RoundSnapshot } from '../types';
import { MAX_PARTICIPANTS, cleanName, withoutDuplicates } from '../lib/names';
import { randomId } from '../lib/random';

export const HISTORY_LIMIT = 200;
/** Rodadas encerradas que podem ser retomadas. */
export const CLOSED_ROUNDS_LIMIT = 20;
/** Espaço máximo das cópias somadas, em caracteres de JSON. */
export const CLOSED_ROUNDS_BUDGET = 2_000_000;

export const initialState: AppState = {
  mode: 'names',
  participants: [],
  names: { winners: 1, removeWinners: true },
  numbers: { min: '1', max: '100', count: '1', allowRepeat: false },
  namesRound: { roundId: 'inicial-nomes', round: 1, drawnIds: [] },
  numbersRound: { roundId: 'inicial-numeros', round: 1, drawn: [] },
  roundSeq: { names: 1, numbers: 1 },
  closedRounds: [],
  history: [],
  drawCounter: 0,
  pending: null,
  result: null,
  keptDuplicates: null,
  linkedDraw: null,
};

export type Action =
  | { type: 'setMode'; mode: Mode }
  | { type: 'addNames'; names: string[] }
  | { type: 'renameParticipant'; id: string; name: string }
  | { type: 'removeParticipant'; id: string }
  | { type: 'clearParticipants' }
  | { type: 'reorderParticipants'; participants: Participant[] }
  | { type: 'removeDuplicates' }
  | { type: 'keepDuplicates'; signature: string }
  | { type: 'setNamesConfig'; patch: Partial<NamesConfig> }
  | { type: 'setNumbersConfig'; patch: Partial<NumbersConfig> }
  | { type: 'startDraw'; draw: PendingDraw }
  | { type: 'finalizeDraw'; id: string }
  | { type: 'resolveResult'; decision: 'kept' | 'removed' }
  | { type: 'dismissResult' }
  | { type: 'newRound'; kind: Mode }
  | { type: 'clearHistory' }
  | { type: 'loadSavedDraw'; names: string[]; winners: number; removeWinners: boolean; draw: LinkedDraw }
  | { type: 'linkDraw'; draw: LinkedDraw | null }
  /** Volta a uma rodada encerrada. Sem a cópia, `fallback` (só números) restaura os campos — usado pelo "Desfazer". */
  | { type: 'resumeRound'; roundId: string; fallback?: NumbersConfig };

/** A rodada teve algum sorteio? Só assim ela termina, ganha cópia e o número avança. */
function roundUsed(state: AppState, kind: Mode): boolean {
  const current = kind === 'names' ? state.namesRound : state.numbersRound;
  const drawn = kind === 'names' ? state.namesRound.drawnIds.length : state.numbersRound.drawn.length;
  return drawn > 0 || state.history.some((h) => h.roundId === current.roundId);
}

function snapshotOf(state: AppState, kind: Mode): RoundSnapshot {
  const base = { closedAt: Date.now(), size: 0 };
  const snap: RoundSnapshot =
    kind === 'names'
      ? {
          ...base,
          kind,
          roundId: state.namesRound.roundId,
          round: state.namesRound.round,
          participants: state.participants,
          names: state.names,
          drawnIds: state.namesRound.drawnIds,
          keptDuplicates: state.keptDuplicates,
          linkedDraw: state.linkedDraw,
        }
      : {
          ...base,
          kind,
          roundId: state.numbersRound.roundId,
          round: state.numbersRound.round,
          numbers: state.numbers,
          drawn: state.numbersRound.drawn,
        };
  return { ...snap, size: JSON.stringify(snap).length };
}

/** Aplica os limites de quantidade e de espaço, mantendo as mais recentes. */
export function fitClosedRounds(rounds: RoundSnapshot[]): RoundSnapshot[] {
  const out: RoundSnapshot[] = [];
  let used = 0;
  for (const r of rounds) {
    if (out.length >= CLOSED_ROUNDS_LIMIT) break;
    if (used + r.size > CLOSED_ROUNDS_BUDGET) continue;
    used += r.size;
    out.push(r);
  }
  return out.length === rounds.length ? rounds : out;
}

/** Cópias de rodadas que já não aparecem no histórico não têm onde ser retomadas. */
export function keepVisibleRounds(rounds: RoundSnapshot[], history: DrawResult[]): RoundSnapshot[] {
  if (rounds.length === 0) return rounds;
  const ids = new Set(history.map((h) => h.roundId));
  const kept = rounds.filter((r) => ids.has(r.roundId));
  return kept.length === rounds.length ? rounds : kept;
}

/**
 * Encerra a rodada atual do modo: guarda a cópia de como ela estava e abre a próxima.
 * Se a rodada ainda não teve sorteio, nada muda (mesmo número, mesmo id).
 */
function closeRound(state: AppState, kind: Mode): AppState {
  if (!roundUsed(state, kind)) return state;
  const snap = snapshotOf(state, kind);
  const visible = state.history.some((h) => h.roundId === snap.roundId);
  const closedRounds = visible
    ? fitClosedRounds([snap, ...state.closedRounds.filter((r) => r.roundId !== snap.roundId)])
    : state.closedRounds;
  const round = state.roundSeq[kind] + 1;
  const roundSeq = { ...state.roundSeq, [kind]: round };
  return kind === 'names'
    ? { ...state, closedRounds, roundSeq, namesRound: { roundId: randomId(), round, drawnIds: [] } }
    : { ...state, closedRounds, roundSeq, numbersRound: { roundId: randomId(), round, drawn: [] } };
}

function resumeRound(state: AppState, roundId: string, fallback?: NumbersConfig): AppState {
  const snap = state.closedRounds.find((r) => r.roundId === roundId);
  if (!snap) return fallback ? reducer(state, { type: 'setNumbersConfig', patch: fallback }) : state;
  const closed = closeRound(state, snap.kind);
  const base = { ...closed, mode: snap.kind, result: null, closedRounds: closed.closedRounds.filter((r) => r.roundId !== roundId) };
  if (snap.kind === 'names') {
    return {
      ...base,
      participants: snap.participants,
      names: snap.names,
      namesRound: { roundId: snap.roundId, round: snap.round, drawnIds: snap.drawnIds },
      keptDuplicates: snap.keptDuplicates,
      linkedDraw: snap.linkedDraw,
    };
  }
  return { ...base, numbers: snap.numbers, numbersRound: { roundId: snap.roundId, round: snap.round, drawn: snap.drawn } };
}

function withoutIds(state: AppState, ids: Set<string>): AppState {
  return {
    ...state,
    participants: state.participants.filter((p) => !ids.has(p.id)),
    namesRound: { ...state.namesRound, drawnIds: state.namesRound.drawnIds.filter((id) => !ids.has(id)) },
  };
}

export function reducer(state: AppState, action: Action): AppState {
  // Enquanto um sorteio está em andamento, só aceitamos a sua conclusão.
  if (state.pending && action.type !== 'finalizeDraw') return state;

  switch (action.type) {
    case 'setMode':
      if (state.mode === action.mode) return state;
      return { ...state, mode: action.mode, result: null };

    case 'addNames': {
      const room = MAX_PARTICIPANTS - state.participants.length;
      if (room <= 0 || action.names.length === 0) return state;
      const added = action.names.slice(0, room).map((name) => ({ id: randomId(), name }));
      return { ...state, participants: [...state.participants, ...added] };
    }

    case 'renameParticipant':
      return {
        ...state,
        participants: state.participants.map((p) => (p.id === action.id ? { ...p, name: action.name } : p)),
      };

    case 'removeParticipant':
      return withoutIds(state, new Set([action.id]));

    case 'clearParticipants':
      return {
        ...closeRound(state, 'names'),
        participants: [],
        keptDuplicates: null,
        linkedDraw: null,
        result: state.result?.kind === 'names' ? null : state.result,
      };

    case 'reorderParticipants':
      return { ...state, participants: action.participants };

    case 'removeDuplicates': {
      const kept = withoutDuplicates(state.participants);
      const keptIds = new Set(kept.map((p) => p.id));
      const removed = new Set(state.participants.filter((p) => !keptIds.has(p.id)).map((p) => p.id));
      return { ...withoutIds(state, removed), keptDuplicates: null };
    }

    case 'keepDuplicates':
      return { ...state, keptDuplicates: action.signature };

    case 'setNamesConfig': {
      const modeChanged = action.patch.removeWinners !== undefined && action.patch.removeWinners !== state.names.removeWinners;
      const base = modeChanged ? closeRound(state, 'names') : state;
      return { ...base, names: { ...state.names, ...action.patch } };
    }

    case 'setNumbersConfig': {
      const numbers = { ...state.numbers, ...action.patch };
      const rulesChanged =
        numbers.min !== state.numbers.min || numbers.max !== state.numbers.max || numbers.allowRepeat !== state.numbers.allowRepeat;
      return { ...(rulesChanged ? closeRound(state, 'numbers') : state), numbers };
    }

    case 'startDraw':
      return { ...state, pending: action.draw, result: null };

    case 'finalizeDraw': {
      const p = state.pending;
      if (!p || p.id !== action.id) return state;
      const order = state.drawCounter + 1;
      const result: DrawResult = {
        id: p.id,
        kind: p.kind,
        order,
        at: p.startedAt,
        items: p.items,
        replacement: p.replacement,
        poolSize: p.poolSize,
        poolLabel: p.poolLabel,
        round: p.round,
        roundId: p.roundId,
        layout: p.layout,
        decision: null,
      };
      let { namesRound, numbersRound } = state;
      if (p.kind === 'names' && !p.replacement) {
        const ids = p.items.map((i) => i.participantId).filter((id): id is string => !!id);
        namesRound = { ...namesRound, drawnIds: [...namesRound.drawnIds, ...ids] };
      }
      if (p.kind === 'numbers' && !p.replacement) {
        const values = p.items.map((i) => i.value).filter((v): v is number => typeof v === 'number');
        numbersRound = { ...numbersRound, drawn: [...numbersRound.drawn, ...values] };
      }
      const history = [result, ...state.history].slice(0, HISTORY_LIMIT);
      return {
        ...state,
        pending: null,
        result,
        drawCounter: order,
        history,
        closedRounds: keepVisibleRounds(state.closedRounds, history),
        namesRound,
        numbersRound,
      };
    }

    case 'resolveResult': {
      const r = state.result;
      if (!r || r.kind !== 'names' || r.decision) return state;
      const resolved = {
        ...state,
        result: { ...r, decision: action.decision },
        history: state.history.map((h) => (h.id === r.id ? { ...h, decision: action.decision } : h)),
      };
      if (action.decision === 'kept') return resolved;
      const ids = new Set(r.items.map((i) => i.participantId).filter((id): id is string => !!id));
      return withoutIds(resolved, ids);
    }

    case 'dismissResult':
      return state.result ? { ...state, result: null } : state;

    case 'newRound':
      return { ...closeRound(state, action.kind), result: null };

    case 'clearHistory':
      return { ...state, history: [], drawCounter: 0, closedRounds: [] };

    case 'loadSavedDraw': {
      // Substitui a lista e começa nova rodada; o histórico fica intacto.
      const participants = action.names
        .map(cleanName)
        .filter(Boolean)
        .slice(0, MAX_PARTICIPANTS)
        .map((name) => ({ id: randomId(), name }));
      if (participants.length === 0) return state;
      return {
        ...closeRound(state, 'names'),
        mode: 'names',
        participants,
        names: { winners: Math.min(Math.max(1, action.winners), participants.length), removeWinners: action.removeWinners },
        keptDuplicates: null,
        result: null,
        linkedDraw: action.draw,
      };
    }

    case 'linkDraw':
      return { ...state, linkedDraw: action.draw };

    case 'resumeRound':
      return resumeRound(state, action.roundId, action.fallback);
  }
}
