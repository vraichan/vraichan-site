-- =====================================================================
-- VRAICHAN SARL – Crédit par niveaux (décidé par le gérant le 30/12/2026)
-- Niveau 1 : jusqu'à 1 000 000 F après 2 commandes payées comptant
-- Niveau 2 : jusqu'à 2 000 000 F après 5 commandes payées à temps
-- Niveau 3 : jusqu'à 4 000 000 F après 10 commandes payées à temps (chèque de garantie)
-- S'ajoute à comptes-pro.sql. Ne supprime ni ne modifie aucune donnée. Peut être relancé.
-- Rien ne s'ouvre tout seul : le gérant fixe toujours le plafond (valider_client) ;
-- ce script refuse seulement un plafond plus haut que le niveau atteint.
-- A coller dans Supabase : SQL Editor > New query > Run.
-- =====================================================================

insert into public.parametres_credit (cle, valeur, libelle) values
  ('niveau1_plafond',    1000000, 'Niveau 1 : plafond (F), après les commandes payées comptant'),
  ('niveau2_commandes',        5, 'Niveau 2 : commandes payées à temps'),
  ('niveau2_plafond',    2000000, 'Niveau 2 : plafond (F)'),
  ('niveau3_commandes',       10, 'Niveau 3 : commandes payées à temps'),
  ('niveau3_plafond',    4000000, 'Niveau 3 : plafond (F), avec chèque de garantie')
on conflict (cle) do nothing;

-- Commandes soldées à temps : comptant payées, ou crédit soldé au plus tard le jour de l'échéance
create or replace function public.commandes_a_temps(p_client uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.commandes co
  where co.client_id = p_client and co.statut not in ('annulee','devis') and co.montant_total > 0
    and (select coalesce(sum(p.montant),0) from public.paiements p where p.commande_id = co.id) >= co.montant_total
    and (not co.a_credit or co.echeance is null
         or (select max(p.date_paiement)::date from public.paiements p where p.commande_id = co.id) <= co.echeance);
$$;

create or replace function public.niveau_credit(p_client uuid) returns int
language sql stable security definer set search_path = public as $$
  select case
    when public.comptant_payees(p_client) < public.param_credit('commandes_comptant_avant') then 0
    when public.commandes_a_temps(p_client) >= public.param_credit('niveau3_commandes') then 3
    when public.commandes_a_temps(p_client) >= public.param_credit('niveau2_commandes') then 2
    else 1 end;
$$;

create or replace function public.plafond_niveau(p_niveau int) returns bigint
language sql stable security definer set search_path = public as $$
  select case p_niveau when 1 then public.param_credit('niveau1_plafond')
                       when 2 then public.param_credit('niveau2_plafond')
                       when 3 then public.param_credit('niveau3_plafond') else 0 end;
$$;

-- Garde-fou : un plafond relevé ne peut pas dépasser le niveau atteint par le client
create or replace function public.verifier_niveau_credit() returns trigger
language plpgsql security definer set search_path = public as $$
declare niv int; maxi bigint;
begin
  if coalesce(new.plafond_credit,0) > coalesce(old.plafond_credit,0) then
    niv := public.niveau_credit(new.id);
    maxi := public.plafond_niveau(niv);
    if new.plafond_credit > maxi then
      raise exception 'Règle VRAICHAN : ce client est au niveau %, plafond % F au plus', niv, maxi;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists clients_niveau_credit on public.clients;
create trigger clients_niveau_credit before update of plafond_credit on public.clients
  for each row execute function public.verifier_niveau_credit();

revoke execute on function public.commandes_a_temps(uuid), public.niveau_credit(uuid),
  public.plafond_niveau(int), public.verifier_niveau_credit() from public, anon;
grant execute on function public.niveau_credit(uuid), public.plafond_niveau(int) to authenticated;
