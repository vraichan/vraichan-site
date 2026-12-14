-- =====================================================================
-- VRAICHAN SARL – Comptes clients pro, ligne de crédit, paiements
-- A coller une seule fois dans Supabase : SQL Editor > New query > Run.
-- Aucune donnée secrète dans ce fichier.
-- =====================================================================

-- ---------- Tables ----------------------------------------------------

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists public.clients (
  id              uuid primary key references auth.users(id) on delete cascade,
  raison_sociale  text not null,
  rccm            text,
  ncc             text,                      -- numéro de compte contribuable (DFE)
  type_client     text not null default 'quincaillerie'
                  check (type_client in ('quincaillerie','chantier','entreprise','revendeur','institution','particulier')),
  contact_nom     text not null,
  telephone       text not null,
  whatsapp        text,
  email           text,
  commune         text,
  quartier        text,
  besoin_mensuel  text,                      -- ex. « 40 t de ciment par mois »
  statut          text not null default 'en_attente'
                  check (statut in ('en_attente','valide','refuse','bloque')),
  plafond_credit  bigint not null default 0 check (plafond_credit >= 0),  -- en F CFA, fixé par VRAICHAN
  delai_jours     int    not null default 7  check (delai_jours between 0 and 90),
  cheque_garantie text,                      -- n° et banque du chèque de garantie (plafond > 2 M F)
  note_interne    text,                      -- visible par VRAICHAN seulement (voir vue client_moi)
  cree_le         timestamptz not null default now(),
  valide_le       timestamptz,
  valide_par      uuid references auth.users(id)
);

-- Règles de crédit validées par le gérant le 14/12/2026
create table if not exists public.parametres (
  cle    text primary key,
  valeur bigint not null,
  libelle text
);
insert into public.parametres (cle, valeur, libelle) values
  ('premier_plafond',          1000000, 'Premier crédit accordé (F)'),
  ('commandes_comptant_avant',       2, 'Commandes payées comptant avant tout crédit'),
  ('delai_jours',                    7, 'Délai de paiement après livraison (jours)'),
  ('seuil_cheque_garantie',    2000000, 'Au-delà de ce plafond : chèque de garantie obligatoire (F)'),
  ('jours_suspension',              15, 'Retard qui suspend le compte (jours)'),
  ('encours_global_max',       5000000, 'Crédit total pour tous les clients (F)')
on conflict (cle) do nothing;

create or replace function public.param(p text) returns bigint
language sql stable security definer set search_path = public as $$
  select valeur from public.parametres where cle = p;
$$;

create table if not exists public.produits (
  code        text primary key,
  libelle     text not null,
  unite       text not null default 't',
  prix        bigint not null check (prix >= 0),   -- prix unitaire TTC livré, F CFA
  qte_min     numeric not null default 1,
  actif       boolean not null default true,
  ordre       int not null default 100
);

create table if not exists public.commandes (
  id             uuid primary key default gen_random_uuid(),
  ref            text unique not null,
  client_id      uuid not null references public.clients(id),
  lignes         jsonb not null,             -- [{code, libelle, qte, unite, prix, montant}]
  total          bigint not null check (total > 0),
  mode           text not null check (mode in ('credit','comptant')),
  lieu_livraison text,
  reglement      text not null default 'wave' check (reglement in ('wave','virement','cheque','especes')),
  statut         text not null default 'nouvelle'
                 check (statut in ('nouvelle','confirmee','livree','annulee')),
  montant_paye   bigint not null default 0 check (montant_paye >= 0),
  livree_le      date,
  echeance       date,                       -- date limite de paiement (crédit)
  cree_le        timestamptz not null default now()
);

create table if not exists public.paiements (
  id           uuid primary key default gen_random_uuid(),
  commande_id  uuid not null references public.commandes(id),
  client_id    uuid not null references public.clients(id),
  montant      bigint not null check (montant > 0),
  moyen        text not null,               -- wave, cinetpay, especes, cheque, virement…
  fournisseur_ref text,                      -- référence Wave / CinetPay
  statut       text not null default 'en_cours' check (statut in ('en_cours','reussi','echoue')),
  cree_le      timestamptz not null default now(),
  confirme_le  timestamptz,
  unique (moyen, fournisseur_ref)
);

create index if not exists commandes_client_idx on public.commandes(client_id);
create index if not exists paiements_commande_idx on public.paiements(commande_id);

-- ---------- Fonctions utilitaires --------------------------------------

create or replace function public.est_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- Encours de crédit d'un client = reste à payer sur ses commandes à crédit non annulées
create or replace function public.encours_client(p_client uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(sum(total - montant_paye), 0)::bigint
  from public.commandes
  where client_id = p_client and mode = 'credit' and statut <> 'annulee' and total > montant_paye;
$$;

create or replace function public.en_retard(p_client uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.commandes
    where client_id = p_client and mode = 'credit' and statut <> 'annulee'
      and total > montant_paye and echeance is not null and echeance < current_date
  );
$$;

create or replace function public.jours_retard(p_client uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(max(current_date - echeance), 0)::int from public.commandes
  where client_id = p_client and mode = 'credit' and statut <> 'annulee'
    and total > montant_paye and echeance is not null and echeance < current_date;
$$;

create or replace function public.comptant_payees(p_client uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.commandes
  where client_id = p_client and mode = 'comptant' and statut <> 'annulee' and montant_paye >= total;
$$;

create or replace function public.encours_global() returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(sum(total - montant_paye), 0)::bigint from public.commandes
  where mode = 'credit' and statut <> 'annulee' and total > montant_paye;
$$;

-- Vue lue par l'espace client (sans la note interne)
create or replace view public.client_moi
with (security_invoker = true) as
select c.id, c.raison_sociale, c.rccm, c.ncc, c.type_client, c.contact_nom, c.telephone,
       c.whatsapp, c.email, c.commune, c.quartier, c.statut, c.plafond_credit, c.delai_jours,
       public.encours_client(c.id) as encours,
       greatest(c.plafond_credit - public.encours_client(c.id), 0) as disponible,
       public.en_retard(c.id) as en_retard,
       public.jours_retard(c.id) as jours_retard,
       public.comptant_payees(c.id) as comptant_payees
from public.clients c
where c.id = auth.uid() or public.est_admin();

-- ---------- Demande d'ouverture de compte ------------------------------

create or replace function public.demander_compte(
  p_raison_sociale text, p_rccm text, p_ncc text, p_type text, p_contact text,
  p_telephone text, p_whatsapp text, p_commune text, p_quartier text, p_besoin text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if coalesce(trim(p_raison_sociale),'') = '' or coalesce(trim(p_contact),'') = ''
     or coalesce(trim(p_telephone),'') = '' then
    raise exception 'Raison sociale, contact et téléphone sont obligatoires';
  end if;
  insert into public.clients (id, raison_sociale, rccm, ncc, type_client, contact_nom, telephone,
                              whatsapp, email, commune, quartier, besoin_mensuel)
  values (auth.uid(), trim(p_raison_sociale), nullif(trim(p_rccm),''), nullif(trim(p_ncc),''),
          coalesce(nullif(p_type,''),'quincaillerie'), trim(p_contact), trim(p_telephone),
          nullif(trim(p_whatsapp),''), (select email from auth.users where id = auth.uid()),
          nullif(trim(p_commune),''), nullif(trim(p_quartier),''), nullif(trim(p_besoin),''))
  on conflict (id) do update set   -- le client peut corriger sa demande tant qu'elle n'est pas validée
    raison_sociale = excluded.raison_sociale, rccm = excluded.rccm, ncc = excluded.ncc,
    type_client = excluded.type_client, contact_nom = excluded.contact_nom,
    telephone = excluded.telephone, whatsapp = excluded.whatsapp, commune = excluded.commune,
    quartier = excluded.quartier, besoin_mensuel = excluded.besoin_mensuel
  where public.clients.statut = 'en_attente';
end $$;

-- ---------- Passer une commande ----------------------------------------
-- Le total est recalculé ici à partir de la table produits : le client ne peut pas le modifier.
-- p_lignes = [{"code":"CIM-DG-325","qte":40}, …]

drop function if exists public.passer_commande(jsonb,text,text);
create or replace function public.passer_commande(p_lignes jsonb, p_mode text, p_lieu text, p_reglement text default 'wave')
returns table (commande_id uuid, ref text, total bigint)
language plpgsql security definer set search_path = public as $$
declare
  c        public.clients%rowtype;
  l        jsonb;
  p        public.produits%rowtype;
  q        numeric;
  lignes   jsonb := '[]'::jsonb;
  t        bigint := 0;
  m        bigint;
  r        text;
  nid      uuid;
begin
  select * into c from public.clients where id = auth.uid();
  if not found then raise exception 'Ouvrez d''abord votre compte client'; end if;
  if c.statut <> 'valide' then raise exception 'Votre compte n''est pas encore validé par VRAICHAN'; end if;
  if p_mode not in ('credit','comptant') then raise exception 'Mode de paiement inconnu'; end if;
  if coalesce(p_reglement,'wave') not in ('wave','virement','cheque','especes') then raise exception 'Moyen de règlement inconnu'; end if;
  if public.jours_retard(c.id) >= public.param('jours_suspension') then
    raise exception 'Compte suspendu : une facture à crédit a plus de % jours de retard. Contactez VRAICHAN.', public.param('jours_suspension');
  end if;
  if jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Panier vide';
  end if;

  for l in select * from jsonb_array_elements(p_lignes) loop
    select * into p from public.produits where code = l->>'code' and actif;
    if not found then raise exception 'Produit indisponible : %', l->>'code'; end if;
    q := (l->>'qte')::numeric;
    if q is null or q <= 0 then raise exception 'Quantité invalide pour %', p.libelle; end if;
    if q < p.qte_min then raise exception 'Minimum % % pour %', p.qte_min, p.unite, p.libelle; end if;
    m := round(q * p.prix);
    t := t + m;
    lignes := lignes || jsonb_build_object('code', p.code, 'libelle', p.libelle, 'qte', q,
                                           'unite', p.unite, 'prix', p.prix, 'montant', m);
  end loop;

  if p_mode = 'credit' then
    if public.en_retard(c.id) then
      raise exception 'Crédit bloqué : une facture à crédit a dépassé son échéance. Réglez-la pour débloquer.';
    end if;
    if c.plafond_credit - public.encours_client(c.id) < t then
      raise exception 'Plafond de crédit dépassé : disponible % F, commande % F',
        greatest(c.plafond_credit - public.encours_client(c.id), 0), t;
    end if;
    if public.encours_global() + t > public.param('encours_global_max') then
      raise exception 'Crédit momentanément indisponible chez VRAICHAN : passez cette commande au comptant ou contactez-nous.';
    end if;
  end if;

  r := 'VRC-' || to_char(now() at time zone 'Africa/Abidjan', 'YYMMDD') || '-' ||
       upper(substr(replace(gen_random_uuid()::text,'-',''), 1, 5));
  insert into public.commandes (ref, client_id, lignes, total, mode, lieu_livraison, reglement)
  values (r, c.id, lignes, t, p_mode, nullif(trim(p_lieu),''), coalesce(p_reglement,'wave'))
  returning id into nid;
  return query select nid, r, t;
end $$;

-- ---------- Actions réservées à VRAICHAN --------------------------------

drop function if exists public.valider_client(uuid,text,bigint,int,text);
create or replace function public.valider_client(p_client uuid, p_statut text, p_plafond bigint,
                                                 p_delai int, p_note text, p_cheque text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  ancien bigint;
  pl bigint := greatest(coalesce(p_plafond,0),0);
begin
  if not public.est_admin() then raise exception 'Réservé à VRAICHAN'; end if;
  select plafond_credit into ancien from public.clients where id = p_client;
  if not found then raise exception 'Client introuvable'; end if;
  if pl > 0 and p_statut <> 'valide' then raise exception 'Un plafond de crédit ne se donne qu''à un compte validé'; end if;
  -- Règle 2 : pas de crédit avant 2 commandes payées comptant ; premier crédit 1 000 000 F au plus
  if pl > 0 and public.comptant_payees(p_client) < public.param('commandes_comptant_avant') then
    raise exception 'Règle VRAICHAN : % commandes payées comptant avant tout crédit (ce client en a %)',
      public.param('commandes_comptant_avant'), public.comptant_payees(p_client);
  end if;
  if pl > 0 and coalesce(ancien,0) = 0 and pl > public.param('premier_plafond') then
    raise exception 'Règle VRAICHAN : le premier crédit est de % F au plus', public.param('premier_plafond');
  end if;
  -- Règle 4 : au-delà de 2 000 000 F, chèque de garantie obligatoire
  if pl > public.param('seuil_cheque_garantie') and coalesce(trim(p_cheque),'') = '' then
    raise exception 'Règle VRAICHAN : au-delà de % F, notez le chèque de garantie du client', public.param('seuil_cheque_garantie');
  end if;
  update public.clients set
    statut = p_statut, plafond_credit = pl,
    delai_jours = coalesce(p_delai, delai_jours), note_interne = p_note,
    cheque_garantie = nullif(trim(p_cheque),''),
    valide_le = case when p_statut = 'valide' and valide_le is null then now() else valide_le end,
    valide_par = case when p_statut = 'valide' then auth.uid() else valide_par end
  where id = p_client;
end $$;

create or replace function public.changer_statut_commande(p_commande uuid, p_statut text)
returns void
language plpgsql security definer set search_path = public as $$
declare d int;
begin
  if not public.est_admin() then raise exception 'Réservé à VRAICHAN'; end if;
  select cl.delai_jours into d from public.commandes co join public.clients cl on cl.id = co.client_id
  where co.id = p_commande;
  update public.commandes set
    statut = p_statut,
    livree_le = case when p_statut = 'livree' then current_date else livree_le end,
    echeance  = case when p_statut = 'livree' and mode = 'credit' then current_date + d else echeance end
  where id = p_commande;
end $$;

create or replace function public.liste_clients()
returns setof public.clients
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.est_admin() then raise exception 'Réservé à VRAICHAN'; end if;
  return query select * from public.clients order by (statut = 'en_attente') desc, cree_le desc;
end $$;

-- Paiement reçu hors ligne (espèces, chèque, virement, Wave sur le téléphone…)
create or replace function public.enregistrer_paiement(p_commande uuid, p_montant bigint, p_moyen text, p_ref text)
returns void
language plpgsql security definer set search_path = public as $$
declare co public.commandes%rowtype;
begin
  if not public.est_admin() then raise exception 'Réservé à VRAICHAN'; end if;
  select * into co from public.commandes where id = p_commande for update;
  if not found then raise exception 'Commande introuvable'; end if;
  if p_montant <= 0 or p_montant > co.total - co.montant_paye then
    raise exception 'Montant invalide (reste à payer : % F)', co.total - co.montant_paye;
  end if;
  insert into public.paiements (commande_id, client_id, montant, moyen, fournisseur_ref, statut, confirme_le)
  values (co.id, co.client_id, p_montant, p_moyen, nullif(trim(p_ref),''), 'reussi', now());
  update public.commandes set montant_paye = montant_paye + p_montant where id = co.id;
end $$;

-- Utilisée uniquement par la fonction serveur « paiement-webhook » (clé service, jamais côté navigateur)
create or replace function public.confirmer_paiement_en_ligne(p_paiement uuid, p_ref text, p_montant bigint)
returns void
language plpgsql security definer set search_path = public as $$
declare pa public.paiements%rowtype;
begin
  select * into pa from public.paiements where id = p_paiement for update;
  if not found or pa.statut = 'reussi' then return; end if;   -- déjà traité : on ignore
  if p_montant <> pa.montant then raise exception 'Montant reçu différent du montant attendu'; end if;
  update public.paiements set statut = 'reussi', fournisseur_ref = coalesce(p_ref, fournisseur_ref),
         confirme_le = now() where id = pa.id;
  update public.commandes set montant_paye = least(total, montant_paye + pa.montant) where id = pa.commande_id;
end $$;
revoke execute on function public.confirmer_paiement_en_ligne(uuid, text, bigint) from public, anon, authenticated;

-- ---------- Sécurité (Row Level Security) ------------------------------

alter table public.admins    enable row level security;
alter table public.clients   enable row level security;
alter table public.produits  enable row level security;
alter table public.commandes enable row level security;
alter table public.paiements enable row level security;
alter table public.parametres enable row level security;
drop policy if exists parametres_lecture on public.parametres;
create policy parametres_lecture on public.parametres for select using (true);

drop policy if exists admins_lecture on public.admins;
create policy admins_lecture on public.admins for select using (user_id = auth.uid());

-- Fiche client : chacun lit la sienne ; VRAICHAN lit tout (la note interne passe par liste_clients()).
drop policy if exists clients_lecture on public.clients;
create policy clients_lecture on public.clients for select using (id = auth.uid() or public.est_admin());

drop policy if exists produits_lecture on public.produits;
create policy produits_lecture on public.produits for select using (actif or public.est_admin());
drop policy if exists produits_admin on public.produits;
create policy produits_admin on public.produits for all using (public.est_admin()) with check (public.est_admin());

drop policy if exists commandes_lecture on public.commandes;
create policy commandes_lecture on public.commandes for select
  using (client_id = auth.uid() or public.est_admin());

drop policy if exists paiements_lecture on public.paiements;
create policy paiements_lecture on public.paiements for select
  using (client_id = auth.uid() or public.est_admin());

revoke all on public.clients from anon, authenticated;
grant select (id, raison_sociale, rccm, ncc, type_client, contact_nom, telephone, whatsapp, email,
              commune, quartier, besoin_mensuel, statut, plafond_credit, delai_jours, cree_le, valide_le)
  on public.clients to authenticated;
grant select on public.client_moi to authenticated;

revoke insert, update, delete on public.commandes, public.paiements from anon, authenticated;
grant select on public.commandes, public.paiements, public.produits to authenticated;
grant select on public.produits to anon;
grant insert, update, delete on public.produits to authenticated;  -- filtré par RLS : VRAICHAN seulement

grant execute on function public.demander_compte(text,text,text,text,text,text,text,text,text,text) to authenticated;
grant execute on function public.passer_commande(jsonb,text,text,text) to authenticated;
grant execute on function public.valider_client(uuid,text,bigint,int,text,text) to authenticated;
grant execute on function public.changer_statut_commande(uuid,text) to authenticated;
grant execute on function public.enregistrer_paiement(uuid,bigint,text,text) to authenticated;
grant execute on function public.liste_clients() to authenticated;
grant select on public.parametres to anon, authenticated;
revoke insert, update, delete on public.parametres from anon, authenticated;
grant execute on function public.encours_global() to authenticated;

-- ---------- Prix de départ (modifiables dans Table Editor > produits) ----
-- Prix validés le 14/12/2026 : livré camion 40 t. De 20 à 39 t : +3 000 F/t. Minimum livré : 20 t.
insert into public.produits (code, libelle, unite, prix, qte_min, ordre) values
  ('CIM-DG-325-40', 'Ciment Dangote CPJ 32.5R – camion complet (40 t)', 't', 79000, 40, 10),
  ('CIM-DG-425-40', 'Ciment Dangote CPJ 42.5N – camion complet (40 t)', 't', 85000, 40, 20),
  ('CIM-DG-325',    'Ciment Dangote CPJ 32.5R – 20 à 39 t',           't', 82000, 20, 30),
  ('CIM-DG-425',    'Ciment Dangote CPJ 42.5N – 20 à 39 t',           't', 88000, 20, 40)
on conflict (code) do nothing;

-- ---------- Dernière étape, après avoir créé VOTRE compte sur vraichan.com/compte.html ----
-- insert into public.admins (user_id) select id from auth.users where email = 'contact@vraichan.com';

-- La fonction serveur (clé service) doit pouvoir confirmer les paiements en ligne
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.confirmer_paiement_en_ligne(uuid, text, bigint) to service_role;
  end if;
end $$;
