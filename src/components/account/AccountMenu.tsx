import { useState } from 'react';
import { Bookmark, CircleUserRound, Loader2, LogOut, UserX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useAccount } from '@/state/AccountState';

const triggerClass = 'size-9 rounded-full text-muted-foreground hover:text-foreground';

export function AccountMenu() {
  const { status, email, openAuth, setSavedOpen, signOut, deleteAccount } = useAccount();
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (status === 'loading') {
    return (
      <Button variant="ghost" size="icon" className={triggerClass} disabled aria-label="Carregando conta">
        <Loader2 className="animate-spin" />
      </Button>
    );
  }

  if (status === 'signedOut') {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" className={triggerClass} aria-label="Entrar ou criar conta" onClick={() => openAuth('signIn')}>
            <CircleUserRound />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Entrar</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className={triggerClass} aria-label={`Conta: ${email ?? ''}`}>
            {/* Inicial do e-mail: mostra de relance que há alguém conectado. */}
            <span className="grid size-7 place-items-center rounded-full bg-foreground text-xs font-semibold text-background uppercase">
              {(email ?? '?').charAt(0)}
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="grid gap-0.5 font-normal">
            <span className="text-xs text-muted-foreground">Conectado como</span>
            <span className="truncate text-sm font-medium" title={email ?? undefined}>
              {email}
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setSavedOpen(true)}>
            <Bookmark />
            Meus sorteios
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void signOut()}>
            <LogOut />
            Sair
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
            <UserX />
            Excluir conta
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Excluir sua conta?"
        description="A conta e todos os sorteios salvos serão apagados para sempre. A lista e o histórico deste aparelho continuam aqui."
        confirmLabel="Excluir conta"
        onConfirm={() => void deleteAccount()}
      />
    </>
  );
}
