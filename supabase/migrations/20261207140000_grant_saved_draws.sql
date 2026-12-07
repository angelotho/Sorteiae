-- Este projeto não expõe tabelas novas à API automaticamente. Só quem está logado acessa
-- saved_draws; visitantes (anon) continuam sem acesso. A RLS restringe cada conta às próprias linhas.
grant select, insert, update, delete on table public.saved_draws to authenticated;
