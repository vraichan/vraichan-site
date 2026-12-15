-- VRAICHAN – chiffrage d'une demande de devis par l'équipe (gérant ou assistant).
-- Fixe le montant total d'une commande encore à chiffrer et la confirme.
create or replace function public.chiffrer_commande(p_commande uuid, p_total numeric)
returns void
language plpgsql security definer set search_path = public as $$
declare co public.commandes%rowtype;
begin
  if not public.est_equipe() then raise exception 'Réservé à VRAICHAN'; end if;
  if p_total is null or p_total <= 0 then raise exception 'Montant invalide'; end if;
  select * into co from public.commandes where id = p_commande for update;
  if not found then raise exception 'Commande introuvable'; end if;
  if co.statut in ('annulee','payee') then raise exception 'Commande déjà close'; end if;
  if public.paye_commande(co.id) > p_total then raise exception 'Montant inférieur à ce qui est déjà payé'; end if;
  update public.commandes set
    montant_total = round(p_total),
    statut = case when co.statut = 'nouvelle' then 'confirmee' else co.statut end,
    updated_at = now()
  where id = p_commande;
end $$;
revoke all on function public.chiffrer_commande(uuid, numeric) from public, anon;
grant execute on function public.chiffrer_commande(uuid, numeric) to authenticated;
