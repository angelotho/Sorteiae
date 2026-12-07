import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Bookmark, BookmarkPlus, ChevronRight, Loader2, MoreHorizontal, PencilLine, RefreshCw, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useApp } from '@/state/AppState';
import { useAccount } from '@/state/AccountState';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useVisualViewport } from '@/hooks/useVisualViewport';
import { notify } from '@/lib/notify';
import { nameKey } from '@/lib/names';
import { formatNumber, plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  MAX_DRAW_NAME,
  MAX_SAVED_DRAWS,
  SavedDrawError,
  cleanDrawName,
  deleteSavedDraw,
  fetchSavedDraw,
  markSavedDrawUsed,
  renameSavedDraw,
  updateSavedDraw,
  validateDrawName,
  type SavedDrawContent,
  type SavedDrawSummary,
} from '@/lib/savedDraws';
import { FormError, SubmitButton, TextField } from './fields';

/** A busca só aparece quando a lista já não cabe de uma olhada. */
const SEARCH_FROM = 9;

function errorMessage(e: unknown): string {
  return e instanceof SavedDrawError ? e.message : 'Algo deu errado. Tente de novo.';
}

function sameNames(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((n, i) => n === b[i]);
}

function usedLabel(d: SavedDrawSummary): string {
  const date = new Date(d.lastUsedAt ?? d.createdAt).toLocaleDateString('pt-BR');
  return d.lastUsedAt ? `usado em ${date}` : `salvo em ${date}`;
}

export function SavedDrawsSheet() {
  const { state } = useApp();
  const { status, savedOpen, setSavedOpen, draws, refreshDraws } = useAccount();
  const desktop = useMediaQuery('(min-width: 640px)');
  const contentRef = useRef<HTMLDivElement>(null);
  const area = useVisualViewport(savedOpen && !desktop);
  const mobileStyle: CSSProperties | undefined = area ? { bottom: area.inset, height: `min(85dvh, ${area.height - 8}px)` } : undefined;
  const signedIn = status === 'signedIn';
  const count = draws.list?.length ?? 0;

  // A cada abertura, mostra o que já tem e atualiza por trás (outro aparelho pode ter mudado algo).
  useEffect(() => {
    if (savedOpen && signedIn) void refreshDraws();
  }, [savedOpen, signedIn, refreshDraws]);

  useEffect(() => {
    const el = document.activeElement;
    if (area && el instanceof HTMLElement && contentRef.current?.contains(el)) el.scrollIntoView({ block: 'nearest' });
  }, [area]);

  return (
    <Sheet open={savedOpen} onOpenChange={setSavedOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" className="h-9 gap-2 rounded-full px-3 text-muted-foreground hover:text-foreground" aria-label="Meus sorteios">
          <Bookmark />
          <span className="hidden sm:inline">Meus sorteios</span>
        </Button>
      </SheetTrigger>
      <SheetContent
        ref={contentRef}
        side={desktop ? 'right' : 'bottom'}
        style={mobileStyle}
        className={cn('gap-0 p-0', desktop ? 'data-[side=right]:w-full data-[side=right]:sm:max-w-[480px]' : 'h-[85dvh] rounded-t-3xl')}
      >
        <SheetHeader className="gap-1 border-b px-5 pt-5 pb-4">
          <SheetTitle className="text-lg font-semibold tracking-tight">Meus sorteios</SheetTitle>
          <SheetDescription className="tabular-nums">
            {!signedIn
              ? 'Listas salvas na sua conta, prontas para sortear.'
              : draws.list
                ? `${formatNumber(count)} de ${MAX_SAVED_DRAWS} salvos`
                : 'Carregando…'}
          </SheetDescription>
        </SheetHeader>

        {signedIn ? <SignedInBody locked={state.pending !== null} /> : <SignedOutBody />}
      </SheetContent>
    </Sheet>
  );
}

function SignedOutBody() {
  const { status, openAuth, setSavedOpen } = useAccount();
  const go = (view: 'signUp' | 'signIn') => {
    setSavedOpen(false);
    openAuth(view);
  };
  return (
    <div className="grid justify-items-center gap-4 px-6 py-16 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-muted">
        <BookmarkPlus className="size-5" aria-hidden />
      </span>
      <div className="grid gap-1.5">
        <p className="font-medium">Sorteia sempre a mesma lista?</p>
        <p className="max-w-[32ch] text-sm leading-relaxed text-muted-foreground">
          Salve uma vez e use de novo com um clique, em qualquer aparelho. A conta é grátis e opcional.
        </p>
      </div>
      <div className="grid w-full max-w-60 gap-2">
        <Button className="h-11 rounded-full" disabled={status === 'loading'} onClick={() => go('signUp')}>
          Criar conta
        </Button>
        <Button variant="ghost" className="h-11 rounded-full" disabled={status === 'loading'} onClick={() => go('signIn')}>
          Entrar
        </Button>
      </div>
    </div>
  );
}

type Pending =
  | { kind: 'use'; draw: SavedDrawSummary; content: SavedDrawContent }
  | { kind: 'overwrite'; draw: SavedDrawSummary }
  | { kind: 'delete'; draw: SavedDrawSummary }
  | null;

function SignedInBody({ locked }: { locked: boolean }) {
  const { state, dispatch } = useApp();
  const { draws, refreshDraws, putDraw, dropDraw, setSavedOpen } = useAccount();
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [renaming, setRenaming] = useState<SavedDrawSummary | null>(null);
  const list = draws.list;

  const visible = useMemo(() => {
    const q = nameKey(query);
    return list && q ? list.filter((d) => nameKey(d.name).includes(q)) : list;
  }, [list, query]);

  const apply = (draw: SavedDrawSummary, content: SavedDrawContent) => {
    dispatch({ type: 'loadSavedDraw', ...content, draw: { id: draw.id, name: draw.name } });
    setSavedOpen(false);
    notify(`"${draw.name}" pronto para sortear.`, 'success');
    const at = new Date().toISOString();
    putDraw({ ...draw, lastUsedAt: at });
    void markSavedDrawUsed(draw.id, at).catch(() => undefined);
  };

  const use = async (draw: SavedDrawSummary) => {
    if (locked || busyId) return;
    setBusyId(draw.id);
    try {
      const content = await fetchSavedDraw(draw.id);
      const current = state.participants.map((p) => p.name);
      if (current.length > 0 && !sameNames(current, content.names)) setPending({ kind: 'use', draw, content });
      else apply(draw, content);
    } catch (e) {
      notify(errorMessage(e), 'error');
      if (e instanceof SavedDrawError && e.kind === 'notFound') dropDraw(draw.id);
    } finally {
      setBusyId(null);
    }
  };

  const overwrite = async (draw: SavedDrawSummary) => {
    setBusyId(draw.id);
    try {
      const saved = await updateSavedDraw(draw.id, {
        names: state.participants.map((p) => p.name),
        winners: state.names.winners,
        removeWinners: state.names.removeWinners,
      });
      putDraw(saved);
      dispatch({ type: 'linkDraw', draw: { id: saved.id, name: saved.name } });
      notify(`"${saved.name}" atualizado com a lista atual.`, 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (draw: SavedDrawSummary) => {
    setBusyId(draw.id);
    try {
      await deleteSavedDraw(draw.id);
      dropDraw(draw.id);
      notify(`"${draw.name}" excluído.`, 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      {list && list.length >= SEARCH_FROM && (
        <div className="relative border-b px-4 py-3">
          <Search className="pointer-events-none absolute top-1/2 left-7 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar sorteio"
            aria-label="Buscar sorteio pelo nome"
            className="h-10 rounded-full bg-background pl-9 text-base shadow-none md:text-sm"
          />
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {locked && <p className="border-b bg-muted/50 px-5 py-2.5 text-xs text-muted-foreground">Aguarde o sorteio terminar para usar ou editar seus sorteios.</p>}

        {!list && draws.loading && <Skeleton />}

        {!list && draws.error && !draws.loading && (
          <div className="grid justify-items-center gap-3 px-6 py-16 text-center" role="alert">
            <p className="font-medium">Não foi possível carregar seus sorteios</p>
            <p className="max-w-[32ch] text-sm text-muted-foreground">{draws.error}</p>
            <Button variant="outline" className="rounded-full" onClick={() => void refreshDraws()}>
              <RefreshCw />
              Tentar de novo
            </Button>
          </div>
        )}

        {list && list.length === 0 && (
          <div className="grid justify-items-center gap-3 px-6 py-16 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-muted">
              <BookmarkPlus className="size-5" aria-hidden />
            </span>
            <p className="font-medium">Nenhum sorteio salvo ainda</p>
            <p className="max-w-[32ch] text-sm leading-relaxed text-muted-foreground">
              Monte uma lista de nomes e toque em <span className="font-medium text-foreground">Salvar sorteio</span>, ao lado de Embaralhar.
            </p>
          </div>
        )}

        {visible && visible.length === 0 && list && list.length > 0 && (
          <p className="px-6 py-12 text-center text-sm text-muted-foreground">Nenhum sorteio com "{query.trim()}".</p>
        )}

        {visible && visible.length > 0 && (
          <ul className="divide-y">
            {visible.map((d) => (
              <Row
                key={d.id}
                draw={d}
                linked={state.linkedDraw?.id === d.id}
                busy={busyId === d.id}
                disabled={locked || (busyId !== null && busyId !== d.id)}
                canOverwrite={state.participants.length > 0}
                onUse={() => void use(d)}
                onRename={() => setRenaming(d)}
                onOverwrite={() => setPending({ kind: 'overwrite', draw: d })}
                onDelete={() => setPending({ kind: 'delete', draw: d })}
              />
            ))}
          </ul>
        )}

        {list && draws.error && (
          <p className="px-5 py-3 text-center text-xs text-muted-foreground" role="status">
            Mostrando a última versão carregada. {draws.error}
          </p>
        )}
      </div>

      <ConfirmDialog
        open={pending?.kind === 'use'}
        onOpenChange={(o) => !o && setPending(null)}
        title={pending ? `Usar "${pending.draw.name}"?` : ''}
        description={`A lista atual (${plural(state.participants.length, 'participante', 'participantes')}) será trocada pela lista salva. O histórico continua salvo.`}
        confirmLabel="Substituir lista"
        onConfirm={() => pending?.kind === 'use' && apply(pending.draw, pending.content)}
      />
      <ConfirmDialog
        open={pending?.kind === 'overwrite'}
        onOpenChange={(o) => !o && setPending(null)}
        title={pending ? `Atualizar "${pending.draw.name}"?` : ''}
        description={`A lista salva (${pending ? plural(pending.draw.count, 'participante', 'participantes') : ''}) será trocada pela lista que está na tela (${plural(state.participants.length, 'participante', 'participantes')}).`}
        confirmLabel="Atualizar"
        onConfirm={() => pending?.kind === 'overwrite' && void overwrite(pending.draw)}
      />
      <ConfirmDialog
        open={pending?.kind === 'delete'}
        onOpenChange={(o) => !o && setPending(null)}
        title={pending ? `Excluir "${pending.draw.name}"?` : ''}
        description="O sorteio salvo some de todos os seus aparelhos. A lista que está na tela não muda."
        confirmLabel="Excluir"
        onConfirm={() => pending?.kind === 'delete' && void remove(pending.draw)}
      />
      <RenameDialog draw={renaming} onClose={() => setRenaming(null)} />
    </>
  );
}

interface RowProps {
  draw: SavedDrawSummary;
  linked: boolean;
  busy: boolean;
  disabled: boolean;
  canOverwrite: boolean;
  onUse: () => void;
  onRename: () => void;
  onOverwrite: () => void;
  onDelete: () => void;
}

function Row({ draw, linked, busy, disabled, canOverwrite, onUse, onRename, onOverwrite, onDelete }: RowProps) {
  return (
    <li className="flex items-center gap-1 pr-3">
      <button
        type="button"
        className="group flex min-w-0 flex-1 items-center gap-3 py-3.5 pl-5 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-60"
        disabled={disabled || busy}
        onClick={onUse}
        aria-label={`Usar ${draw.name}`}
      >
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[0.9375rem] font-semibold tracking-[-0.01em]">{draw.name}</span>
            {linked && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[0.6875rem] font-medium text-muted-foreground">na tela</span>}
          </span>
          <span className="truncate text-xs text-muted-foreground tabular-nums">
            {plural(draw.count, 'participante', 'participantes')} · {plural(draw.winners, 'vencedor', 'vencedores')} · {usedLabel(draw)}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-muted-foreground transition-colors group-hover:text-foreground">
          {busy ? <Loader2 className="size-4 animate-spin" aria-label="Carregando" /> : <>Usar<ChevronRight className="size-4" aria-hidden /></>}
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-10 shrink-0 rounded-full text-muted-foreground" disabled={disabled || busy} aria-label={`Mais ações para ${draw.name}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          <DropdownMenuItem onSelect={onRename}>
            <PencilLine />
            Renomear
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onOverwrite} disabled={!canOverwrite}>
            <RefreshCw />
            Atualizar com a lista atual
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onDelete}>
            <Trash2 />
            Excluir
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function Skeleton() {
  return (
    <ul className="divide-y" aria-label="Carregando seus sorteios" aria-busy>
      {[0, 1, 2].map((i) => (
        <li key={i} className="grid gap-2 px-5 py-4">
          <span className="h-4 w-2/5 animate-pulse rounded bg-muted" />
          <span className="h-3 w-3/5 animate-pulse rounded bg-muted" />
        </li>
      ))}
    </ul>
  );
}

function RenameDialog({ draw, onClose }: { draw: SavedDrawSummary | null; onClose: () => void }) {
  return (
    <Dialog open={draw !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-sm">{draw && <RenameForm key={draw.id} draw={draw} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function RenameForm({ draw, onClose }: { draw: SavedDrawSummary; onClose: () => void }) {
  const { state, dispatch } = useApp();
  const { putDraw } = useAccount();
  const [name, setName] = useState(draw.name);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const invalid = validateDrawName(name);
    setError(invalid);
    setFormError(null);
    if (invalid) return;
    if (cleanDrawName(name) === draw.name) return onClose();
    setBusy(true);
    try {
      const saved = await renameSavedDraw(draw.id, name);
      putDraw(saved);
      if (state.linkedDraw?.id === saved.id) dispatch({ type: 'linkDraw', draw: { id: saved.id, name: saved.name } });
      notify(`Renomeado para "${saved.name}".`, 'success');
      onClose();
    } catch (err) {
      if (err instanceof SavedDrawError && err.kind === 'duplicate') setError('Você já tem um sorteio com esse nome.');
      else setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-xl font-semibold tracking-[-0.035em]">Renomear sorteio</DialogTitle>
        <DialogDescription>O nome aparece em Meus sorteios.</DialogDescription>
      </DialogHeader>
      <form className="grid gap-4" onSubmit={submit} noValidate>
        <TextField
          label="Nome do sorteio"
          autoComplete="off"
          autoFocus
          maxLength={MAX_DRAW_NAME + 20}
          value={name}
          error={error}
          hint={<span className="tabular-nums">{cleanDrawName(name).length}/{MAX_DRAW_NAME}</span>}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
        />
        {formError && <FormError>{formError}</FormError>}
        <SubmitButton busy={busy}>Salvar nome</SubmitButton>
      </form>
    </>
  );
}
