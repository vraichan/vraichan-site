-- Envoi automatique des devis par mail : petite table de comptage, pour empêcher les abus. Préparé le 26/12/2026.
-- À lancer une fois dans l'éditeur SQL de Supabase. Ne change aucune table existante.
-- Retrait : drop function public.reserver_envoi(text, text); drop table public.envois_devis;
create table if not exists public.envois_devis (ref text primary key, mail text, cree_le timestamptz not null default now());
alter table public.envois_devis enable row level security;
revoke all on public.envois_devis from anon, authenticated;
create index if not exists envois_devis_date on public.envois_devis (cree_le);

-- Rend 'ok', 'deja' (même numéro) ou 'limite'. Resend offre 100 mails par jour ; une demande en prend 2 au plus : 40 demandes par jour.
create or replace function public.reserver_envoi(p_ref text, p_mail text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(26122026);
  delete from public.envois_devis where cree_le < now() - interval '30 days';
  if exists (select 1 from public.envois_devis where ref = p_ref) then return 'deja'; end if;
  if (select count(*) from public.envois_devis where cree_le > date_trunc('day', now())) >= 40 then return 'limite'; end if;
  if p_mail <> '' and (select count(*) from public.envois_devis where mail = lower(p_mail) and cree_le > now() - interval '1 day') >= 3 then return 'limite'; end if;
  insert into public.envois_devis (ref, mail) values (p_ref, nullif(lower(p_mail), ''));
  return 'ok';
end $$;
revoke all on function public.reserver_envoi(text, text) from public, anon, authenticated;
grant execute on function public.reserver_envoi(text, text) to service_role;
