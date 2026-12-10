import { useMemo, useRef, useState } from 'react';
import { History, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { AppState, DrawResult, Mode, RoundSnapshot } from '@/types';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useApp } from '@/state/AppState';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { notify } from '@/lib/notify';
import { sameNames } from '@/lib/names';
import { formatDateTime, formatNumber, ordinal, plural } from '@/lib/format';
import { cn } from '@/lib/utils';

const PREVIEW = 15;
/** Sorteios visíveis por rodada antes de "Mostrar mais". */
const PER_ROUND = 5;
/** Rodadas por página. */
const PAGE = 10;

interface RoundGroup {
  key: string;
  kind: Mode;
  round: number;
  roundId?: string;
  entries: DrawResult[];
  lastAt: number;
}

/** Agrupa por rodada, na ordem do último sorteio. Registros antigos (sem id) juntam-se aos vizinhos da mesma rodada. */
function groupByRound(history: DrawResult[]): RoundGroup[] {
  const groups: RoundGroup[] = [];
  const byId = new Map<string, RoundGroup>();
  let legacy: RoundGroup | null = null;
  for (const entry of history) {
    if (entry.roundId) {
      legacy = null;
      let g = byId.get(entry.roundId);
      if (!g) {
        g = { key: entry.roundId, kind: entry.kind, round: entry.round, roundId: entry.roundId, entries: [], lastAt: entry.at };
        byId.set(entry.roundId, g);
        groups.push(g);
      }
      g.entries.push(entry);
    } else if (legacy && legacy.kind === entry.kind && legacy.round === entry.round) {
      legacy.entries.push(entry);
    } else {
      legacy = { key: `antigo-${entry.id}`, kind: entry.kind, round: entry.round, entries: [entry], lastAt: entry.at };
      groups.push(legacy);
    }
  }
  return groups;
}

const saiu = (n: number) => `${formatNumber(n)} já ${n === 1 ? 'saiu' : 'saíram'}`;

/** O que a rodada representa agora: a atual (estado vivo), uma encerrada com cópia, ou só registros. */
function roundMeta(group: RoundGroup, state: AppState, snap: RoundSnapshot | undefined, current: boolean): string {
  const draws = plural(group.entries.length, 'sorteio', 'sorteios');
  const parts: string[] = [];
  if (group.kind === 'names') {
    const live = current ? { participants: state.participants, names: state.names, drawnIds: state.namesRound.drawnIds } : snap?.kind === 'names' ? snap : null;
    if (live) {
      parts.push(plural(live.participants.length, 'participante', 'participantes'));
      parts.push(live.names.removeWinners ? saiu(live.drawnIds.length) : draws);
    } else parts.push(draws);
  } else {
    const live = current ? { numbers: state.numbers, drawn: state.numbersRound.drawn } : snap?.kind === 'numbers' ? snap : null;
    if (live) {
      parts.push(group.entries[0].poolLabel);
      parts.push(live.numbers.allowRepeat ? draws : saiu(new Set(live.drawn).size));
    } else parts.push(draws);
  }
  parts.push(formatDateTime(group.lastAt));
  return parts.join(' · ');
}

function namesRoundHasDraws(state: AppState): boolean {
  return state.namesRound.drawnIds.length > 0 || state.history.some((h) => h.roundId === state.namesRound.roundId);
}

export function HistorySheet() {
  const { state, dispatch } = useApp();
  const desktop = useMediaQuery('(min-width: 640px)');
  const [open, setOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmResume, setConfirmResume] = useState<RoundSnapshot | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const focusDraw = useRef(false);
  const { history } = state;
  const groups = useMemo(() => groupByRound(history), [history]);
  const locked = state.pending !== null;

  const doResume = (snap: RoundSnapshot) => {
    const previous = { roundId: state.numbersRound.roundId, numbers: state.numbers };
    dispatch({ type: 'resumeRound', roundId: snap.roundId });
    focusDraw.current = true;
    setOpen(false);
    if (snap.kind === 'names') {
      const out = snap.drawnIds.length;
      const detail = snap.names.removeWinners
        ? `${saiu(out)}, ${formatNumber(snap.participants.length - out)} ainda ${snap.participants.length - out === 1 ? 'concorre' : 'concorrem'}`
        : plural(snap.participants.length, 'participante', 'participantes');
      notify(`Rodada ${snap.round} retomada · ${detail}.`, 'success');
    } else {
      const pool = history.find((h) => h.roundId === snap.roundId)?.poolLabel;
      const detail = [pool, snap.numbers.allowRepeat ? 'com repetição' : saiu(new Set(snap.drawn).size)].filter(Boolean).join(', ');
      toast.success(`Rodada ${snap.round} retomada · ${detail}.`, {
        id: `retomar-${snap.roundId}`,
        action: {
          label: 'Desfazer',
          onClick: () => dispatch({ type: 'resumeRound', roundId: previous.roundId, fallback: previous.numbers }),
        },
      });
    }
  };

  const resume = (snap: RoundSnapshot) => {
    if (locked) return;
    if (snap.kind === 'names') {
      const current = state.participants.map((p) => p.name);
      if (current.length > 0 && !sameNames(current, snap.participants.map((p) => p.name))) return setConfirmResume(snap);
    }
    doResume(snap);
  };

  const toggleExpanded = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" className="h-9 gap-2 rounded-full px-3 text-muted-foreground hover:text-foreground">
          <History />
          <span className="hidden sm:inline">Histórico</span>
          {history.length > 0 && <span className="text-xs tabular-nums text-muted-foreground">{history.length}</span>}
        </Button>
      </SheetTrigger>
      <SheetContent
        side={desktop ? 'right' : 'bottom'}
        className={cn('gap-0 p-0', desktop ? 'data-[side=right]:w-full data-[side=right]:sm:max-w-[580px]' : 'h-[85dvh] rounded-t-3xl')}
        onCloseAutoFocus={(e) => {
          if (!focusDraw.current) return;
          // Depois de retomar, a pessoa continua direto do botão de sortear.
          focusDraw.current = false;
          const target = document.querySelector<HTMLButtonElement>('[data-draw-button]');
          if (!target) return;
          e.preventDefault();
          target.focus({ preventScroll: true });
          target.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }}
      >
        <SheetHeader className="gap-1 border-b px-5 pt-5 pb-4">
          <SheetTitle className="text-lg font-semibold tracking-tight">Histórico</SheetTitle>
          <SheetDescription>
            {history.length === 0
              ? 'Nenhum sorteio registrado.'
              : `${plural(history.length, 'sorteio registrado', 'sorteios registrados')} em ${plural(groups.length, 'rodada', 'rodadas')}`}
          </SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {history.length === 0 ? (
            <div className="grid justify-items-center gap-1.5 px-6 py-20 text-center">
              <p className="font-medium">Ainda não há sorteios</p>
              <p className="max-w-[32ch] text-sm text-muted-foreground">
                Cada resultado aparece aqui, agrupado por rodada. Rodadas encerradas podem ser retomadas de onde pararam.
              </p>
            </div>
          ) : (
            <ol>
              {groups.slice(0, limit).map((group) => {
                const current = group.roundId !== undefined && group.roundId === (group.kind === 'names' ? state.namesRound : state.numbersRound).roundId;
                const snap = group.roundId ? state.closedRounds.find((r) => r.roundId === group.roundId) : undefined;
                const meta = roundMeta(group, state, snap, current);
                const isExpanded = expanded.has(group.key);
                const shown = isExpanded ? group.entries : group.entries.slice(0, PER_ROUND);
                const hidden = group.entries.length - shown.length;
                const title = `${group.kind === 'names' ? 'Nomes' : 'Números'} · Rodada ${group.round}`;
                return (
                  <li key={group.key} className="border-b last:border-b-0">
                    <section aria-label={title}>
                      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border/60 bg-background/90 px-5 py-3 backdrop-blur-md">
                        <div className="grid min-w-0 gap-0.5">
                          <h3 className="text-sm font-medium tracking-tight">{title}</h3>
                          <p className="text-xs text-pretty text-muted-foreground tabular-nums">
                            {meta}
                          </p>
                        </div>
                        {current ? (
                          <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">Atual</span>
                        ) : snap ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="shrink-0 gap-1.5 rounded-full active:scale-[0.96]"
                            disabled={locked}
                            onClick={() => resume(snap)}
                            aria-label={`Retomar ${title.toLowerCase()}, ${meta.split(' · ').slice(0, 2).join(', ')}`}
                          >
                            <RotateCcw />
                            Retomar
                          </Button>
                        ) : null}
                      </div>
                      <ol className="divide-y divide-border/60">
                        {shown.map((entry) => (
                          <Entry key={entry.id} entry={entry} />
                        ))}
                      </ol>
                      {(hidden > 0 || (isExpanded && group.entries.length > PER_ROUND)) && (
                        <div className="px-5 pb-3">
                          <button
                            type="button"
                            className="text-xs font-medium text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground hover:decoration-foreground"
                            onClick={() => toggleExpanded(group.key)}
                          >
                            {hidden > 0 ? `Mostrar mais ${plural(hidden, 'sorteio', 'sorteios')}` : 'Mostrar menos'}
                          </button>
                        </div>
                      )}
                    </section>
                  </li>
                );
              })}
            </ol>
          )}
          {groups.length > limit && (
            <div className="flex justify-center py-4">
              <Button variant="outline" size="sm" className="rounded-full" onClick={() => setLimit((l) => l + PAGE)}>
                Ver rodadas anteriores
              </Button>
            </div>
          )}
        </div>

        {history.length > 0 && (
          <div className="border-t p-3">
            <Button
              variant="ghost"
              className="w-full rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              disabled={locked}
              onClick={() => setConfirmClear(true)}
            >
              <Trash2 />
              Limpar histórico
            </Button>
          </div>
        )}

        <ConfirmDialog
          open={confirmClear}
          onOpenChange={setConfirmClear}
          title="Limpar o histórico?"
          description={`${plural(history.length, 'registro será apagado', 'registros serão apagados')}, junto com as rodadas guardadas. A lista e a rodada atual não mudam.`}
          confirmLabel="Limpar histórico"
          onConfirm={() => {
            dispatch({ type: 'clearHistory' });
            notify('Histórico limpo.', 'success');
          }}
        />

        <ConfirmDialog
          open={confirmResume !== null}
          onOpenChange={(v) => !v && setConfirmResume(null)}
          title={`Retomar a rodada ${confirmResume?.round ?? ''}?`}
          description={
            namesRoundHasDraws(state)
              ? `A lista atual (${plural(state.participants.length, 'participante', 'participantes')}) será substituída. A rodada atual fica guardada no Histórico.`
              : `A lista atual (${plural(state.participants.length, 'participante', 'participantes')}) será substituída e não poderá ser recuperada pelo Histórico.`
          }
          confirmLabel={namesRoundHasDraws(state) ? 'Retomar' : 'Substituir e retomar'}
          onConfirm={() => {
            if (confirmResume) doResume(confirmResume);
            setConfirmResume(null);
          }}
        />
      </SheetContent>
    </Sheet>
  );
}

function Entry({ entry }: { entry: DrawResult }) {
  const names = entry.kind === 'names';
  const shown = entry.items.slice(0, PREVIEW);
  const rest = entry.items.length - shown.length;
  const rule = entry.replacement ? (names ? 'com reposição' : 'com repetição') : 'sem repetição';

  return (
    <li className="grid gap-2 px-5 py-4 [content-visibility:auto] [contain-intrinsic-size:auto_96px]">
      <div className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground tabular-nums">
        <span className="font-medium text-foreground">Sorteio {entry.order}</span>
        <time dateTime={new Date(entry.at).toISOString()}>{formatDateTime(entry.at)}</time>
      </div>
      {names ? (
        <ol className="grid gap-0.5 text-[0.9375rem] font-medium break-words">
          {shown.map((item, i) => (
            <li key={i}>
              {entry.items.length > 1 && <span className="mr-2 inline-block w-6 text-muted-foreground tabular-nums">{ordinal(i + 1)}</span>}
              {item.label}
            </li>
          ))}
        </ol>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {shown.map((item, i) => (
            <li key={i} className="rounded-lg bg-muted px-2 py-0.5 text-sm font-semibold tabular-nums">
              {item.label}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        {rest > 0 && <span className="text-foreground/70">e mais {rest}. </span>}
        {entry.poolLabel}, {rule}
        {entry.decision === 'removed' ? '. Removido da lista.' : '.'}
      </p>
    </li>
  );
}
