-- Meus sorteios: listas de nomes salvas por usuário.
-- Cada usuário só enxerga e altera os próprios registros (RLS).

create or replace function public.valid_participant_names(names text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(bool_and(char_length(n) between 1 and 120 and position(',' in n) = 0), false)
  from unnest(names) as n
$$;

create table public.saved_draws (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name              text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  -- Nome normalizado (minúsculas, sem acentos), calculado no app: garante nome único por usuário.
  name_key          text not null check (char_length(name_key) between 1 and 120),
  participants      text[] not null check (cardinality(participants) between 1 and 20000 and public.valid_participant_names(participants)),
  participant_count int generated always as (cardinality(participants)) stored,
  winners           int not null default 1 check (winners between 1 and 20000),
  remove_winners    boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  last_used_at      timestamptz,
  unique (user_id, name_key)
);

comment on table public.saved_draws is 'Listas de nomes salvas em "Meus sorteios". Nunca guarda resultados.';

alter table public.saved_draws enable row level security;

create policy "dono lê" on public.saved_draws
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "dono cria" on public.saved_draws
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "dono altera" on public.saved_draws
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "dono apaga" on public.saved_draws
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Limite de 50 sorteios por conta.
create or replace function public.saved_draws_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.saved_draws where user_id = new.user_id) >= 50 then
    raise exception 'Limite de sorteios salvos atingido.' using errcode = 'P0001', hint = 'saved_draws_limit';
  end if;
  return new;
end;
$$;

create trigger saved_draws_limit
  before insert on public.saved_draws
  for each row execute function public.saved_draws_limit();

-- updated_at muda só quando o conteúdo muda (marcar como usado não conta).
create or replace function public.saved_draws_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.name, new.participants, new.winners, new.remove_winners)
     is distinct from (old.name, old.participants, old.winners, old.remove_winners) then
    new.updated_at = now();
  end if;
  return new;
end;
$$;

create trigger saved_draws_touch
  before update on public.saved_draws
  for each row execute function public.saved_draws_touch();

-- Exclusão da própria conta (LGPD). O cascade apaga os sorteios salvos.
create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Não autenticado.' using errcode = '42501';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;

revoke all on function public.saved_draws_limit() from public, anon, authenticated;
revoke all on function public.saved_draws_touch() from public, anon, authenticated;
