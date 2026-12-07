-- rls_auto_enable() é a função de evento criada pelo Supabase para ligar RLS em toda tabela nova.
-- Ela não pode ser chamada diretamente (retorna event_trigger), mas o linter de segurança aponta
-- EXECUTE liberado para anon/authenticated. Revogar não afeta o gatilho de evento.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
