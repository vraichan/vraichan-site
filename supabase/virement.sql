-- Coordonnées bancaires VRAICHAN pour les virements (ajout seulement).
-- Saisies par le gérant dans gestion.html ; lisibles uniquement par les clients validés et l'équipe.
create table if not exists public.infos_virement (
  id          int primary key default 1 check (id = 1),
  titulaire   text not null default 'VRAICHAN SARL',
  banque      text not null default '',
  agence      text not null default '',
  rib         text not null default '',
  iban        text not null default '',
  bic         text not null default '',
  maj_le      timestamptz not null default now()
);
insert into public.infos_virement (id) values (1) on conflict (id) do nothing;

alter table public.infos_virement enable row level security;
revoke all on public.infos_virement from anon, authenticated;
grant select, update on public.infos_virement to authenticated;

drop policy if exists infos_virement_lecture on public.infos_virement;
create policy infos_virement_lecture on public.infos_virement for select to authenticated
  using (public.est_equipe()
         or exists (select 1 from public.clients c where c.user_id = auth.uid() and c.statut = 'valide'));

drop policy if exists infos_virement_gerant on public.infos_virement;
create policy infos_virement_gerant on public.infos_virement for update to authenticated
  using (public.est_gerant()) with check (public.est_gerant());

select 'infos_virement ok' as resultat, (select count(*) from public.infos_virement) as lignes;
