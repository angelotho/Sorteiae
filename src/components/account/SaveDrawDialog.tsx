import { useEffect, useState, type FormEvent } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useApp } from '@/state/AppState';
import { useAccount } from '@/state/AccountState';
import { toast } from 'sonner';
import { plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  MAX_DRAW_NAME,
  SavedDrawError,
  cleanDrawName,
  createSavedDraw,
  replaceSavedDrawByName,
  updateSavedDraw,
  validateDrawName,
  type SavedDrawContent,
} from '@/lib/savedDraws';
import { FormError, SubmitButton, TextField } from './fields';

type Target = 'update' | 'new';

/** Resumo da configuração: "12 participantes · 1 vencedor · não repete quem já saiu". */
export function describeDraw(count: number, winners: number, removeWinners: boolean): string {
  return [
    plural(count, 'participante', 'participantes'),
    plural(winners, 'vencedor', 'vencedores'),
    removeWinners ? 'não repete quem já saiu' : 'todos concorrem sempre',
  ].join(' · ');
}

export function SaveDrawDialog() {
  const { saveOpen, setSaveOpen } = useAccount();
  return (
    <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
      <DialogContent className="rounded-2xl sm:max-w-sm">{saveOpen && <SaveForm onDone={() => setSaveOpen(false)} />}</DialogContent>
    </Dialog>
  );
}

function SaveForm({ onDone }: { onDone: () => void }) {
  const { state, dispatch } = useApp();
  const { putDraw, setSavedOpen, draws } = useAccount();
  const linked = state.linkedDraw;
  const [target, setTarget] = useState<Target>(linked ? 'update' : 'new');
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState(false);
  const [busy, setBusy] = useState(false);
  const count = state.participants.length;
  const content: SavedDrawContent = {
    names: state.participants.map((p) => p.name),
    winners: state.names.winners,
    removeWinners: state.names.removeWinners,
  };

  // O vínculo pode sumir durante o diálogo (sorteio excluído em outro lugar).
  useEffect(() => {
    if (!linked) setTarget('new');
  }, [linked]);

  const finish = (saved: Awaited<ReturnType<typeof createSavedDraw>>, message: string) => {
    if (draws.list) putDraw(saved);
    dispatch({ type: 'linkDraw', draw: { id: saved.id, name: saved.name } });
    onDone();
    toast.success(message, { description: 'Está em Meus sorteios.', action: { label: 'Ver', onClick: () => setSavedOpen(true) } });
  };

  const save = async (replace: boolean) => {
    setError(null);
    if (count === 0) return setError('Adicione pelo menos um participante antes de salvar.');
    if (target === 'new') {
      const invalid = validateDrawName(name);
      setNameError(invalid);
      if (invalid) return;
    }
    setBusy(true);
    try {
      if (target === 'update' && linked) {
        finish(await updateSavedDraw(linked.id, content), `"${linked.name}" atualizado.`);
      } else if (replace) {
        const saved = await replaceSavedDrawByName({ name, content });
        finish(saved, `"${saved.name}" substituído.`);
      } else {
        const saved = await createSavedDraw({ name, content });
        finish(saved, `"${saved.name}" salvo.`);
      }
    } catch (e) {
      const err = e instanceof SavedDrawError ? e : new SavedDrawError('unknown', 'Não foi possível salvar. Tente de novo.');
      if (err.kind === 'duplicate') setDuplicate(true);
      else if (err.kind === 'notFound' && target === 'update') {
        dispatch({ type: 'linkDraw', draw: null });
        setError('Esse sorteio foi excluído. Salve como novo.');
      } else setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy) void save(false);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-xl font-semibold tracking-[-0.035em]">Salvar sorteio</DialogTitle>
        <DialogDescription className="tabular-nums">{describeDraw(count, state.names.winners, state.names.removeWinners)}</DialogDescription>
      </DialogHeader>

      <form className="grid gap-4" onSubmit={submit} noValidate>
        {linked && (
          <fieldset className="grid gap-2">
            <legend className="sr-only">Onde salvar</legend>
            <Choice checked={target === 'update'} onSelect={() => setTarget('update')} title={`Atualizar "${linked.name}"`} detail="Troca a lista salva por esta." />
            <Choice checked={target === 'new'} onSelect={() => setTarget('new')} title="Salvar como novo" detail="Mantém o original e cria outro." />
          </fieldset>
        )}

        {target === 'new' && (
          <TextField
            label="Nome do sorteio"
            placeholder="Ex.: Lanchonetes do mês"
            autoComplete="off"
            autoFocus
            maxLength={MAX_DRAW_NAME + 20}
            value={name}
            error={nameError}
            hint={<span className="tabular-nums">{cleanDrawName(name).length}/{MAX_DRAW_NAME}</span>}
            onChange={(e) => {
              setName(e.target.value);
              setNameError(null);
              setDuplicate(false);
            }}
          />
        )}

        {duplicate && (
          <div role="alert" className="grid gap-2 rounded-xl bg-amber-500/10 px-3.5 py-3 text-sm text-amber-900 animate-rise dark:text-amber-200">
            <p>Já existe um sorteio chamado "{cleanDrawName(name)}". Quer substituir a lista dele por esta?</p>
            <div className="flex gap-1">
              <Button type="button" size="sm" variant="ghost" className="h-8 hover:bg-amber-500/15" disabled={busy} onClick={() => void save(true)}>
                Substituir
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-8 hover:bg-amber-500/15" disabled={busy} onClick={() => setDuplicate(false)}>
                Escolher outro nome
              </Button>
            </div>
          </div>
        )}

        {error && <FormError>{error}</FormError>}

        <SubmitButton busy={busy} disabled={duplicate}>
          {target === 'update' ? 'Atualizar' : 'Salvar'}
        </SubmitButton>
      </form>
    </>
  );
}

function Choice({ checked, onSelect, title, detail }: { checked: boolean; onSelect: () => void; title: string; detail: string }) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
        checked ? 'border-foreground/25 bg-muted/60' : 'hover:bg-muted/40',
      )}
    >
      <input type="radio" name="destino" checked={checked} onChange={onSelect} className="mt-0.5 size-4 shrink-0 accent-foreground" />
      <span className="grid min-w-0 gap-0.5">
        <span className="truncate text-sm font-medium">{title}</span>
        <span className="text-xs text-muted-foreground">{detail}</span>
      </span>
    </label>
  );
}
