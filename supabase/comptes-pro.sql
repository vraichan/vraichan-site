-- =====================================================================
-- VRAICHAN SARL – Comptes clients pro, ligne de crédit, paiements
-- S'ajoute à la base VRAICHAN existante (clients, commandes, lignes_commande,
-- paiements, produits, equipe, est_equipe()). Ne supprime ni ne modifie
-- aucune donnée existante. Peut être relancé sans risque.
-- A coller dans Supabase : SQL Editor > New query > Run.
-- =====================================================================

-- ---------- Colonnes ajoutées (aucune n'est obligatoire) ----------------
alter table public.clients   add column if not exists activite        text;   -- quincaillerie, chantier…
alter table public.clients   add column if not exists quartier        text;
alter table public.clients   add column if not exists besoin_mensuel  text;
alter table public.clients   add column if not exists cheque_garantie text;   -- n° et banque (plafond > 2 M F)
alter table public.clients   add column if not exists valide_le       timestamptz;
alter table public.clients   add column if not exists valide_par      uuid references auth.users(id);
alter table public.commandes add column if not exists date_livree     date;
alter table public.commandes add column if not exists echeance        date;   -- date limite de paiement (crédit)
alter table public.produits  add column if not exists commande_pro    boolean not null default false; -- commandable en ligne par les comptes pro

-- ---------- Règles de crédit validées par le gérant le 14/12/2026 -------
create table if not exists public.parametres_credit (
  cle     text primary key,
  valeur  bigint not null,
  libelle text
);
insert into public.parametres_credit (cle, valeur, libelle) values
  ('premier_plafond',          1000000, 'Premier crédit accordé (F)'),
  ('commandes_comptant_avant',       2, 'Commandes payées comptant avant tout crédit'),
  ('delai_jours',                    7, 'Délai de paiement après livraison (jours)'),
  ('seuil_cheque_garantie',    2000000, 'Au-delà de ce plafond : chèque de garantie obligatoire (F)'),
  ('jours_suspension',              15, 'Retard qui suspend le compte (jours)'),
  ('encours_global_max',       5000000, 'Crédit total pour tous les clients (F)')
on conflict (cle) do nothing;

create or replace function public.param_credit(p text) returns bigint
language sql stable security definer set search_path = public as $$
  select valeur from public.parametres_credit where cle = p;
$$;

-- Paiements en ligne en attente de confirmation par l'opérateur (Wave)
create table if not exists public.paiements_en_ligne (
  id              uuid primary key default gen_random_uuid(),
  commande_id     uuid not null references public.commandes(id) on delete cascade,
  client_id       uuid not null references public.clients(id),
  montant         numeric not null check (montant > 0),
  fournisseur     text not null default 'wave',
  fournisseur_ref text,
  statut          text not null default 'en_cours' check (statut in ('en_cours','reussi','echoue')),
  paiement_id     uuid references public.paiements(id),
  cree_le         timestamptz not null default now(),
  confirme_le     timestamptz,
  unique (fournisseur, fournisseur_ref)
);

-- ---------- Fonctions de calcul ----------------------------------------
create or replace function public.est_gerant() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.equipe where user_id = auth.uid() and role = 'gerant');
$$;

create or replace function public.paye_commande(p_commande uuid) returns numeric
language sql stable security definer set search_path = public as $$
  -- Montant payé visible seulement par l'équipe, le client propriétaire de la commande, ou le serveur (webhook)
  select coalesce(sum(p.montant), 0) from public.paiements p
  where p.commande_id = p_commande
    and (auth.uid() is null or public.est_equipe()
         or exists (select 1 from public.commandes co join public.clients c on c.id = co.client_id
                    where co.id = p_commande and c.user_id = auth.uid()));
$$;

-- Crédit utilisé par un client : reste à payer sur ses commandes à crédit non annulées
create or replace function public.encours_pro(p_client uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(greatest(co.montant_total - public.paye_commande(co.id), 0)), 0)
  from public.commandes co
  where co.client_id = p_client and co.a_credit and co.statut <> 'annulee';
$$;

create or replace function public.encours_global() returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(greatest(co.montant_total - public.paye_commande(co.id), 0)), 0)
  from public.commandes co where co.a_credit and co.statut <> 'annulee';
$$;

create or replace function public.jours_retard(p_client uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(max(current_date - co.echeance), 0)::int from public.commandes co
  where co.client_id = p_client and co.a_credit and co.statut <> 'annulee'
    and co.echeance is not null and co.echeance < current_date
    and co.montant_total > public.paye_commande(co.id);
$$;

create or replace function public.comptant_payees(p_client uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.commandes co
  where co.client_id = p_client and not co.a_credit and co.statut not in ('annulee','devis')
    and co.montant_total > 0 and public.paye_commande(co.id) >= co.montant_total;
$$;

-- ---------- Vues lues par les pages compte.html et gestion.html --------
create or replace view public.client_moi with (security_invoker = true) as
select c.id, c.raison_sociale, c.rccm, c.ncc, coalesce(c.activite, c.type_client) as type_client,
       c.nom_contact as contact_nom, c.telephone, c.whatsapp, c.email, c.commune, c.quartier,
       c.statut, c.plafond_credit, c.delai_paiement_jours as delai_jours,
       public.encours_pro(c.id) as encours,
       greatest(c.plafond_credit - public.encours_pro(c.id), 0) as disponible,
       public.jours_retard(c.id) > 0 as en_retard,
       public.jours_retard(c.id) as jours_retard,
       public.comptant_payees(c.id) as comptant_payees
from public.clients c
where c.user_id = auth.uid();

create or replace view public.commandes_pro with (security_invoker = true) as
select co.id, co.numero as ref, co.client_id, co.created_at as cree_le,
       coalesce((select json_agg(json_build_object('libelle', l.designation, 'qte', l.quantite, 'unite', l.unite,
                                                   'prix', l.prix_unitaire, 'montant', l.montant) order by l.designation)
                 from public.lignes_commande l where l.commande_id = co.id), '[]'::json) as lignes,
       co.montant_total as total,
       case when co.a_credit then 'credit' else 'comptant' end as mode,
       coalesce(co.mode_paiement, 'wave') as reglement,
       co.adresse_livraison as lieu_livraison,
       case co.statut when 'devis' then 'nouvelle' when 'en_livraison' then 'confirmee'
                      when 'payee' then 'livree' else co.statut end as statut,
       public.paye_commande(co.id) as montant_paye,
       co.echeance, co.date_livree as livree_le, co.canal
from public.commandes co
where co.client_id is not null;

create or replace view public.paiements_pro with (security_invoker = true) as
select p.id, p.commande_id, p.montant, p.mode as moyen, p.reference as fournisseur_ref,
       'reussi'::text as statut, p.date_paiement as cree_le, p.date_paiement as confirme_le
from public.paiements p;

create or replace view public.produits_pro with (security_invoker = true) as
select p.id::text as code, p.nom as libelle, p.unite, p.prix_reference as prix,
       coalesce(p.quantite_min, 1) as qte_min, p.actif, p.ordre, p.commande_pro, p.categorie, p.famille, p.marque
from public.produits p;

-- ---------- Demande d'ouverture de compte ------------------------------
create or replace function public.demander_compte(
  p_raison_sociale text, p_rccm text, p_ncc text, p_type text, p_contact text,
  p_telephone text, p_whatsapp text, p_commune text, p_quartier text, p_besoin text
) returns void
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if coalesce(trim(p_raison_sociale),'') = '' or coalesce(trim(p_contact),'') = ''
     or coalesce(trim(p_telephone),'') = '' then
    raise exception 'Raison sociale, contact et téléphone sont obligatoires';
  end if;
  t := case p_type when 'quincaillerie' then 'pro' when 'chantier' then 'entreprise' when 'revendeur' then 'grossiste'
                   when 'entreprise' then 'entreprise' when 'institution' then 'institution' when 'particulier' then 'particulier'
                   else 'pro' end;
  if exists (select 1 from public.clients where user_id = auth.uid()) then
    update public.clients set
      raison_sociale = trim(p_raison_sociale), rccm = nullif(trim(p_rccm),''), ncc = nullif(trim(p_ncc),''),
      type_client = t, activite = nullif(p_type,''), nom_contact = trim(p_contact), telephone = trim(p_telephone),
      whatsapp = nullif(trim(p_whatsapp),''), commune = nullif(trim(p_commune),''), quartier = nullif(trim(p_quartier),''),
      besoin_mensuel = nullif(trim(p_besoin),'')
    where user_id = auth.uid() and statut = 'en_attente';   -- corrigeable tant que non validé
  else
    insert into public.clients (user_id, raison_sociale, rccm, ncc, type_client, activite, nom_contact, telephone,
                                whatsapp, email, ville, commune, quartier, besoin_mensuel, delai_paiement_jours)
    values (auth.uid(), trim(p_raison_sociale), nullif(trim(p_rccm),''), nullif(trim(p_ncc),''), t, nullif(p_type,''),
            trim(p_contact), trim(p_telephone), nullif(trim(p_whatsapp),''),
            (select email from auth.users where id = auth.uid()), 'Abidjan',
            nullif(trim(p_commune),''), nullif(trim(p_quartier),''), nullif(trim(p_besoin),''),
            public.param_credit('delai_jours'));
  end if;
end $$;

-- ---------- Passer une commande ----------------------------------------
-- Les prix viennent de la table produits : le client ne peut pas les modifier.
-- p_lignes = [{"code":"<id du produit>","qte":40}, …]
create or replace function public.passer_commande(p_lignes jsonb, p_mode text, p_lieu text, p_reglement text default 'wave')
returns table (commande_id uuid, ref text, total numeric)
language plpgsql security definer set search_path = public as $$
declare
  c   public.clients%rowtype;
  l   jsonb;
  p   public.produits%rowtype;
  q   numeric;
  t   numeric := 0;
  nid uuid;
  num text;
begin
  select * into c from public.clients where user_id = auth.uid();
  if not found then raise exception 'Ouvrez d''abord votre compte client'; end if;
  if c.statut <> 'valide' then raise exception 'Votre compte n''est pas encore validé par VRAICHAN'; end if;
  if p_mode not in ('credit','comptant') then raise exception 'Mode de paiement inconnu'; end if;
  if coalesce(p_reglement,'wave') not in ('wave','virement','cheque','especes') then raise exception 'Moyen de règlement inconnu'; end if;
  if public.jours_retard(c.id) >= public.param_credit('jours_suspension') then
    raise exception 'Compte suspendu : une facture à crédit a plus de % jours de retard. Contactez VRAICHAN.', public.param_credit('jours_suspension');
  end if;
  if jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then raise exception 'Panier vide'; end if;

  for l in select * from jsonb_array_elements(p_lignes) loop
    select * into p from public.produits where id::text = l->>'code' and actif and commande_pro and prix_reference is not null;
    if not found then raise exception 'Produit indisponible en ligne : %', l->>'code'; end if;
    q := (l->>'qte')::numeric;
    if q is null or q <= 0 then raise exception 'Quantité invalide pour %', p.nom; end if;
    if q < coalesce(p.quantite_min, 0) then raise exception 'Minimum % % pour %', p.quantite_min, p.unite, p.nom; end if;
    t := t + round(q * p.prix_reference);
  end loop;

  if p_mode = 'credit' then
    if public.jours_retard(c.id) > 0 then
      raise exception 'Crédit bloqué : une facture à crédit a dépassé son échéance. Réglez-la pour débloquer.';
    end if;
    if c.plafond_credit - public.encours_pro(c.id) < t then
      raise exception 'Plafond de crédit dépassé : disponible % F, commande % F',
        greatest(c.plafond_credit - public.encours_pro(c.id), 0), t;
    end if;
    if public.encours_global() + t > public.param_credit('encours_global_max') then
      raise exception 'Crédit momentanément indisponible chez VRAICHAN : passez cette commande au comptant ou contactez-nous.';
    end if;
  end if;

  insert into public.commandes (client_id, canal, statut, mode_livraison, ville_livraison, adresse_livraison,
                                mode_paiement, a_credit, notes)
  values (c.id, 'site', 'devis', 'livraison', 'Abidjan', nullif(trim(p_lieu),''),
          coalesce(p_reglement,'wave'), p_mode = 'credit', 'Commande compte pro')
  returning id, numero into nid, num;

  for l in select * from jsonb_array_elements(p_lignes) loop
    select * into p from public.produits where id::text = l->>'code';
    insert into public.lignes_commande (commande_id, produit_id, designation, quantite, unite, prix_unitaire)
    values (nid, p.id, p.nom, (l->>'qte')::numeric, p.unite, p.prix_reference);
  end loop;

  return query select nid, num, (select co.montant_total from public.commandes co where co.id = nid);
end $$;

-- Un client ne peut pas créer lui-même une commande à crédit par la table : seulement par passer_commande
create or replace function public.garde_credit() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.a_credit and current_user in ('anon','authenticated') and not public.est_equipe() then
    raise exception 'Les commandes à crédit passent par votre espace client';
  end if;
  return new;
end $$;
drop trigger if exists trg_garde_credit on public.commandes;
create trigger trg_garde_credit before insert on public.commandes for each row execute function public.garde_credit();

-- ---------- Actions réservées à VRAICHAN --------------------------------
create or replace function public.valider_client(p_client uuid, p_statut text, p_plafond numeric,
                                                 p_delai int, p_note text, p_cheque text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  ancien numeric;
  pl numeric := greatest(coalesce(p_plafond,0),0);
begin
  if not public.est_equipe() then raise exception 'Réservé à VRAICHAN'; end if;
  if p_statut not in ('en_attente','valide','suspendu') then raise exception 'Statut inconnu'; end if;
  select plafond_credit into ancien from public.clients where id = p_client;
  if not found then raise exception 'Client introuvable'; end if;
  if pl <> coalesce(ancien,0) and not public.est_gerant() then raise exception 'Seul le gérant fixe un plafond de crédit'; end if;
  if pl > 0 and p_statut <> 'valide' then raise exception 'Un plafond de crédit ne se donne qu''à un compte validé'; end if;
  if pl > 0 and public.comptant_payees(p_client) < public.param_credit('commandes_comptant_avant') then
    raise exception 'Règle VRAICHAN : % commandes payées comptant avant tout crédit (ce client en a %)',
      public.param_credit('commandes_comptant_avant'), public.comptant_payees(p_client);
  end if;
  if pl > 0 and coalesce(ancien,0) = 0 and pl > public.param_credit('premier_plafond') then
    raise exception 'Règle VRAICHAN : le premier crédit est de % F au plus', public.param_credit('premier_plafond');
  end if;
  if pl > public.param_credit('seuil_cheque_garantie') and coalesce(trim(p_cheque),'') = '' then
    raise exception 'Règle VRAICHAN : au-delà de % F, notez le chèque de garantie du client', public.param_credit('seuil_cheque_garantie');
  end if;
  update public.clients set
    statut = p_statut, plafond_credit = pl, credit_autorise = pl > 0,
    delai_paiement_jours = coalesce(p_delai, delai_paiement_jours), notes = p_note,
    cheque_garantie = nullif(trim(p_cheque),''),
    valide_le = case when p_statut = 'valide' and valide_le is null then now() else valide_le end,
    valide_par = case when p_statut = 'valide' then auth.uid() else valide_par end
  where id = p_client;
end $$;

-- p_statut : confirmee, livree ou annulee
create or replace function public.changer_statut_commande(p_commande uuid, p_statut text)
returns void
language plpgsql security definer set search_path = public as $$
declare co public.commandes%rowtype; d int;
begin
  if not public.est_equipe() then raise exception 'Réservé à VRAICHAN'; end if;
  if p_statut not in ('confirmee','livree','annulee') then raise exception 'Statut inconnu'; end if;
  select * into co from public.commandes where id = p_commande for update;
  if not found then raise exception 'Commande introuvable'; end if;
  select delai_paiement_jours into d from public.clients where id = co.client_id;
  update public.commandes set
    statut = case when p_statut = 'livree' and public.paye_commande(co.id) >= co.montant_total then 'payee' else p_statut end,
    date_livree = case when p_statut = 'livree' then current_date else date_livree end,
    echeance    = case when p_statut = 'livree' and co.a_credit then current_date + coalesce(d, 7) else echeance end,
    updated_at  = now()
  where id = p_commande;
end $$;

create or replace function public.liste_clients_pro()
returns table (id uuid, raison_sociale text, type_client text, rccm text, ncc text, contact_nom text,
               telephone text, email text, commune text, quartier text, besoin_mensuel text, statut text,
               plafond_credit numeric, delai_jours int, cheque_garantie text, note_interne text, cree_le timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.est_equipe() then raise exception 'Réservé à VRAICHAN'; end if;
  return query select c.id, c.raison_sociale, coalesce(c.activite, c.type_client), c.rccm, c.ncc, c.nom_contact,
    c.telephone, c.email, c.commune, c.quartier, c.besoin_mensuel, c.statut, c.plafond_credit, c.delai_paiement_jours,
    c.cheque_garantie, c.notes, c.created_at
  from public.clients c where c.user_id is not null
  order by (c.statut = 'en_attente') desc, c.created_at desc;
end $$;

-- Paiement reçu hors ligne (espèces, chèque, virement, Wave sur le téléphone…)
create or replace function public.enregistrer_paiement(p_commande uuid, p_montant numeric, p_moyen text, p_ref text)
returns void
language plpgsql security definer set search_path = public as $$
declare co public.commandes%rowtype; reste numeric;
begin
  if not public.est_equipe() then raise exception 'Réservé à VRAICHAN'; end if;
  if p_moyen not in ('wave','orange_money','mtn_momo','virement','especes','cheque') then
    raise exception 'Moyen inconnu : wave, virement, cheque ou especes';
  end if;
  select * into co from public.commandes where id = p_commande for update;
  if not found then raise exception 'Commande introuvable'; end if;
  reste := co.montant_total - public.paye_commande(co.id);
  if p_montant <= 0 or p_montant > reste then raise exception 'Montant invalide (reste à payer : % F)', reste; end if;
  insert into public.paiements (commande_id, montant, mode, reference, enregistre_par)
  values (co.id, p_montant, p_moyen, nullif(trim(p_ref),''), auth.uid());
  if co.statut = 'livree' and p_montant >= reste then
    update public.commandes set statut = 'payee', updated_at = now() where id = co.id;
  end if;
end $$;

create or replace function public.maj_produit_pro(p_code text, p_prix numeric, p_actif boolean, p_pro boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.est_equipe() then raise exception 'Réservé à VRAICHAN'; end if;
  update public.produits set prix_reference = p_prix, actif = p_actif, commande_pro = p_pro where id::text = p_code;
end $$;

-- Paiement en ligne : création (par la fonction serveur « paiement ») et confirmation (par « paiement-webhook »)
create or replace function public.creer_paiement_en_ligne(p_user uuid, p_commande uuid, p_montant numeric)
returns uuid
language plpgsql security definer set search_path = public as $$
declare co public.commandes%rowtype; cid uuid; nid uuid;
begin
  select id into cid from public.clients where user_id = p_user and statut = 'valide';
  if cid is null then raise exception 'Compte non validé'; end if;
  select * into co from public.commandes where id = p_commande and client_id = cid;
  if not found or co.statut = 'annulee' then raise exception 'Commande introuvable'; end if;
  if p_montant <= 0 or p_montant > co.montant_total - public.paye_commande(co.id) then raise exception 'Montant invalide'; end if;
  insert into public.paiements_en_ligne (commande_id, client_id, montant) values (co.id, cid, p_montant) returning id into nid;
  return nid;
end $$;

create or replace function public.confirmer_paiement_en_ligne(p_paiement uuid, p_ref text, p_montant numeric)
returns void
language plpgsql security definer set search_path = public as $$
declare pa public.paiements_en_ligne%rowtype; pid uuid; co public.commandes%rowtype;
begin
  select * into pa from public.paiements_en_ligne where id = p_paiement for update;
  if not found or pa.statut = 'reussi' then return; end if;   -- déjà traité : on ignore
  if p_montant <> pa.montant then raise exception 'Montant reçu différent du montant attendu'; end if;
  insert into public.paiements (commande_id, montant, mode, reference, notes)
  values (pa.commande_id, pa.montant, 'wave', p_ref, 'Paiement en ligne Wave') returning id into pid;
  update public.paiements_en_ligne set statut = 'reussi', fournisseur_ref = coalesce(p_ref, fournisseur_ref),
         confirme_le = now(), paiement_id = pid where id = pa.id;
  select * into co from public.commandes where id = pa.commande_id;
  if co.statut = 'livree' and public.paye_commande(co.id) >= co.montant_total then
    update public.commandes set statut = 'payee', updated_at = now() where id = co.id;
  end if;
end $$;

create or replace function public.paiement_en_ligne_ref(p_paiement uuid, p_ref text) returns void
language sql security definer set search_path = public as $$
  update public.paiements_en_ligne set fournisseur_ref = p_ref where id = p_paiement;
$$;

-- ---------- Sécurité -----------------------------------------------------
alter table public.parametres_credit  enable row level security;
alter table public.paiements_en_ligne enable row level security;
drop policy if exists parametres_credit_lecture on public.parametres_credit;
create policy parametres_credit_lecture on public.parametres_credit for select using (true);
drop policy if exists paiements_en_ligne_equipe on public.paiements_en_ligne;
create policy paiements_en_ligne_equipe on public.paiements_en_ligne for select using (public.est_equipe());

revoke all on public.parametres_credit, public.paiements_en_ligne from anon, authenticated;
grant select on public.parametres_credit to anon, authenticated;
grant select on public.paiements_en_ligne to authenticated;
grant select on public.client_moi, public.commandes_pro, public.paiements_pro, public.produits_pro to authenticated;
grant select on public.produits_pro to anon;

revoke execute on function public.demander_compte(text,text,text,text,text,text,text,text,text,text),
  public.passer_commande(jsonb,text,text,text), public.valider_client(uuid,text,numeric,int,text,text),
  public.changer_statut_commande(uuid,text), public.liste_clients_pro(), public.enregistrer_paiement(uuid,numeric,text,text),
  public.maj_produit_pro(text,numeric,boolean,boolean), public.creer_paiement_en_ligne(uuid,uuid,numeric),
  public.confirmer_paiement_en_ligne(uuid,text,numeric), public.paiement_en_ligne_ref(uuid,text),
  public.encours_global(), public.encours_pro(uuid), public.jours_retard(uuid), public.comptant_payees(uuid),
  public.paye_commande(uuid), public.param_credit(text), public.est_gerant(), public.garde_credit()
  from public, anon;
grant execute on function public.demander_compte(text,text,text,text,text,text,text,text,text,text),
  public.passer_commande(jsonb,text,text,text), public.valider_client(uuid,text,numeric,int,text,text),
  public.changer_statut_commande(uuid,text), public.liste_clients_pro(), public.enregistrer_paiement(uuid,numeric,text,text),
  public.maj_produit_pro(text,numeric,boolean,boolean), public.encours_global(), public.encours_pro(uuid),
  public.jours_retard(uuid), public.comptant_payees(uuid), public.paye_commande(uuid), public.param_credit(text),
  public.est_gerant(), public.est_equipe()
  to authenticated;
revoke execute on function public.creer_paiement_en_ligne(uuid,uuid,numeric), public.confirmer_paiement_en_ligne(uuid,text,numeric),
  public.paiement_en_ligne_ref(uuid,text) from authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.creer_paiement_en_ligne(uuid,uuid,numeric), public.confirmer_paiement_en_ligne(uuid,text,numeric),
      public.paiement_en_ligne_ref(uuid,text), public.paye_commande(uuid) to service_role;
    grant select on public.clients, public.commandes to service_role;
    grant select, update on public.paiements_en_ligne to service_role;
  end if;
end $$;

-- ---------- Ciment Dangote commandable en ligne (prix validés le 14/12/2026) ----
-- Livré camion 40 t ; de 20 à 39 t : +3 000 F/t. Les autres produits restent sur devis.
insert into public.produits (categorie, famille, marque, nom, unite, prix_reference, quantite_min, actif, ordre, commande_pro)
select v.* from (values
  ('BTP','Ciment','Dangote','Ciment Dangote CPJ 32.5R – camion complet (40 t et plus)','tonne',79000::numeric,40::numeric,true,1,true),
  ('BTP','Ciment','Dangote','Ciment Dangote CPJ 42.5N – camion complet (40 t et plus)','tonne',85000::numeric,40::numeric,true,2,true),
  ('BTP','Ciment','Dangote','Ciment Dangote CPJ 32.5R – 20 à 39 t','tonne',82000::numeric,20::numeric,true,3,true),
  ('BTP','Ciment','Dangote','Ciment Dangote CPJ 42.5N – 20 à 39 t','tonne',88000::numeric,20::numeric,true,4,true)
) as v(categorie,famille,marque,nom,unite,prix_reference,quantite_min,actif,ordre,commande_pro)
where not exists (select 1 from public.produits p where p.nom = v.nom);

-- ---------- Dernière étape, après avoir créé VOTRE compte sur vraichan.com/compte.html ----
-- insert into public.equipe (user_id, nom, role)
--   select id, 'Nice (gérant)', 'gerant' from auth.users where email = 'contact@vraichan.com'
--   on conflict (user_id) do update set role = 'gerant';
