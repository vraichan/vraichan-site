-- =====================================================================
-- VRAICHAN SARL – Suivi GPS des livraisons (version d'essai, 25/12/2026)
-- S'ajoute à la base existante : 3 tables et des fonctions nouvelles, toutes nommées suivi_…
-- Ne modifie aucune table, aucun prix, aucune commande. Peut être relancé.
-- Pour tout retirer : supabase/suivi-gps-retrait.sql
-- Installé dans la base en service le 25/12/2026 à 12 h 50, avec l'accord du gérant, pour un essai entre nous.
--
-- Qui voit quoi :
--  - le client : sa livraison seulement, avec le lien secret qu'il a reçu ;
--  - le chauffeur : la livraison qu'on lui a confiée, avec un autre lien secret ;
--  - l'équipe VRAICHAN connectée : toutes les livraisons ;
--  - personne d'autre : les tables sont fermées, on passe seulement par ces fonctions.
-- La position n'existe que pendant la livraison : elle est effacée à l'arrivée.
-- =====================================================================

create table if not exists public.suivi_livraisons (
  id               uuid primary key default gen_random_uuid(),
  commande_id      uuid references public.commandes(id) on delete set null,
  client_id        uuid references public.clients(id) on delete set null,
  reference        text not null,
  client_nom       text not null,
  client_tel       text,
  chargement       text,
  destination      text,
  dest_lat         double precision check (dest_lat between -90 and 90),
  dest_lng         double precision check (dest_lng between -180 and 180),
  chauffeur_nom    text not null,
  camion           text,
  jeton_client     text not null unique default replace(gen_random_uuid()::text, '-', ''),
  jeton_chauffeur  text not null unique default replace(gen_random_uuid()::text, '-', ''),
  statut           text not null default 'prevue' check (statut in ('prevue','en_route','livree','annulee')),
  en_pause         boolean not null default false,
  duree_max_h      int not null default 24 check (duree_max_h between 1 and 72),
  accord_le        timestamptz,             -- le chauffeur a accepté de partager sa position
  parti_le         timestamptz,
  arrive_le        timestamptz,
  expire_le        timestamptz,             -- le partage s'arrête seul à cette heure
  lat              double precision,
  lng              double precision,
  precision_m      real,
  position_le      timestamptz,
  cree_le          timestamptz not null default now(),
  cree_par         uuid default auth.uid()
);
create index if not exists suivi_livraisons_client on public.suivi_livraisons (client_id);

create table if not exists public.suivi_points (
  livraison_id uuid not null references public.suivi_livraisons(id) on delete cascade,
  pris_le      timestamptz not null,
  lat          double precision not null,
  lng          double precision not null,
  primary key (livraison_id, pris_le)
);

-- Téléphones de clients à prévenir au départ (notification du navigateur)
create table if not exists public.suivi_abonnes (
  livraison_id uuid not null references public.suivi_livraisons(id) on delete cascade,
  adresse      text not null,
  prevenu_le   timestamptz,
  primary key (livraison_id, adresse)
);

-- ---------- Sécurité des tables ----------------------------------------
alter table public.suivi_livraisons enable row level security;
alter table public.suivi_points     enable row level security;
alter table public.suivi_abonnes    enable row level security;
revoke all on public.suivi_livraisons, public.suivi_points, public.suivi_abonnes from public, anon, authenticated;
grant select on public.suivi_livraisons to authenticated;
drop policy if exists suivi_livraisons_equipe on public.suivi_livraisons;
create policy suivi_livraisons_equipe on public.suivi_livraisons for select to authenticated using (public.est_equipe());

-- ---------- Outils internes --------------------------------------------
-- Efface les positions des livraisons finies ou dont le temps est dépassé.
create or replace function public.suivi_menage() returns void
language sql security definer set search_path = public as $$
  delete from public.suivi_points p using public.suivi_livraisons s
   where s.id = p.livraison_id and (s.statut <> 'en_route' or s.expire_le < now());
  update public.suivi_livraisons set lat = null, lng = null, precision_m = null, position_le = null
   where lat is not null and (statut <> 'en_route' or expire_le < now());
$$;

-- ---------- Équipe VRAICHAN --------------------------------------------
create or replace function public.suivi_creer(p jsonb) returns table (id uuid, jeton_client text, jeton_chauffeur text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare co public.commandes%rowtype; n public.suivi_livraisons%rowtype;
begin
  if not public.est_equipe() then raise exception 'Réservé à VRAICHAN'; end if;
  if coalesce(trim(p->>'client_nom'),'') = '' or coalesce(trim(p->>'chauffeur_nom'),'') = '' then
    raise exception 'Le nom du client et celui du chauffeur sont obligatoires';
  end if;
  if nullif(p->>'commande_id','') is not null then
    select * into co from public.commandes c where c.id = (p->>'commande_id')::uuid;
    if not found then raise exception 'Commande introuvable'; end if;
    if co.statut = 'annulee' then raise exception 'Cette commande est annulée'; end if;
  end if;
  perform public.suivi_menage();
  insert into public.suivi_livraisons (commande_id, client_id, reference, client_nom, client_tel, chargement, destination,
      dest_lat, dest_lng, chauffeur_nom, camion, duree_max_h)
  values (co.id, co.client_id, coalesce(co.numero, nullif(trim(p->>'reference'),''), 'LIV-' || to_char(now(), 'YYMMDD-HH24MI')),
      trim(p->>'client_nom'), nullif(trim(p->>'client_tel'),''), nullif(trim(p->>'chargement'),''), nullif(trim(p->>'destination'),''),
      (p->>'dest_lat')::double precision, (p->>'dest_lng')::double precision, trim(p->>'chauffeur_nom'),
      nullif(trim(p->>'camion'),''), coalesce((p->>'duree_max_h')::int, 24))
  returning * into n;
  return query select n.id, n.jeton_client, n.jeton_chauffeur;
end $$;

-- Fin décidée par VRAICHAN (chauffeur sans réseau, livraison annulée…)
create or replace function public.suivi_terminer(p_id uuid, p_statut text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.est_equipe() then raise exception 'Réservé à VRAICHAN'; end if;
  if p_statut not in ('livree','annulee') then raise exception 'Statut inconnu'; end if;
  update public.suivi_livraisons set statut = p_statut, en_pause = false,
    arrive_le = case when p_statut = 'livree' then now() end
  where id = p_id and statut in ('prevue','en_route');
  if not found then raise exception 'Livraison introuvable ou déjà terminée'; end if;
  perform public.suivi_menage();
end $$;

-- ---------- Chauffeur (lien secret) ------------------------------------
create or replace function public.suivi_chauffeur_voir(p_jeton text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('reference', reference, 'client_nom', client_nom, 'client_tel', client_tel, 'chargement', chargement,
    'destination', destination, 'dest_lat', dest_lat, 'dest_lng', dest_lng, 'chauffeur_nom', chauffeur_nom, 'camion', camion,
    'statut', case when statut = 'en_route' and expire_le < now() then 'expiree' else statut end,
    'en_pause', en_pause, 'parti_le', parti_le, 'arrive_le', arrive_le, 'expire_le', expire_le,
    'jeton_client', jeton_client)                       -- pour envoyer le lien au client
  from public.suivi_livraisons where jeton_chauffeur = p_jeton;
$$;

create or replace function public.suivi_demarrer(p_jeton text, p_accord boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.suivi_livraisons%rowtype;
begin
  select * into s from public.suivi_livraisons where jeton_chauffeur = p_jeton for update;
  if not found then raise exception 'Lien inconnu'; end if;
  if not coalesce(p_accord, false) then raise exception 'Le chauffeur doit accepter le partage de sa position'; end if;
  if s.statut in ('livree','annulee') then raise exception 'Cette livraison est déjà terminée'; end if;
  if s.statut = 'prevue' then
    update public.suivi_livraisons set statut = 'en_route', accord_le = now(), parti_le = now(), en_pause = false,
      expire_le = now() + make_interval(hours => duree_max_h) where id = s.id;
  end if;                                                -- déjà en route : un deuxième appui ne change rien
  return public.suivi_chauffeur_voir(p_jeton);
end $$;

create or replace function public.suivi_pause(p_jeton text, p_pause boolean) returns text
language plpgsql security definer set search_path = public as $$
begin
  update public.suivi_livraisons set en_pause = p_pause where jeton_chauffeur = p_jeton and statut = 'en_route' and expire_le > now();
  if not found then return 'fini'; end if;
  return case when p_pause then 'pause' else 'en_route' end;
end $$;

-- p_points = [{"age":12,"lat":5.35,"lng":-4.01,"p":8}, …] ; age = secondes écoulées depuis la mesure,
-- pour rester juste même si l'horloge du téléphone est fausse. Plusieurs points à la fois après une coupure de réseau.
create or replace function public.suivi_positions(p_jeton text, p_points jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare s public.suivi_livraisons%rowtype; nb int;
begin
  select * into s from public.suivi_livraisons where jeton_chauffeur = p_jeton for update;
  if not found or s.statut <> 'en_route' or s.expire_le < now() then return 'fini'; end if;
  if s.en_pause then return 'pause'; end if;
  if jsonb_typeof(p_points) <> 'array' or jsonb_array_length(p_points) > 500 then raise exception 'Points invalides'; end if;
  select count(*) into nb from public.suivi_points where livraison_id = s.id;
  if nb > 20000 then return 'fini'; end if;              -- garde-fou : 72 h à une position toutes les 13 s
  with pts as (
    select distinct on (1) now() - make_interval(secs => greatest((x->>'age')::double precision, 0)) as pris_le,
           (x->>'lat')::double precision as lat, (x->>'lng')::double precision as lng, (x->>'p')::real as p
    from jsonb_array_elements(p_points) x
    where (x->>'lat')::double precision between -90 and 90 and (x->>'lng')::double precision between -180 and 180
  ), bons as (select * from pts where pris_le >= s.parti_le - interval '2 minutes'),   -- rien d'avant le départ
  garde as (insert into public.suivi_points (livraison_id, pris_le, lat, lng) select s.id, pris_le, lat, lng from bons on conflict do nothing)
  update public.suivi_livraisons l set lat = d.lat, lng = d.lng, precision_m = d.p, position_le = d.pris_le
    from (select * from bons order by pris_le desc limit 1) d
    where l.id = s.id and (l.position_le is null or d.pris_le >= l.position_le);
  return 'en_route';
end $$;

create or replace function public.suivi_livrer(p_jeton text) returns text
language plpgsql security definer set search_path = public as $$
begin
  update public.suivi_livraisons set statut = 'livree', en_pause = false, arrive_le = now()
    where jeton_chauffeur = p_jeton and statut = 'en_route';
  if not found and not exists (select 1 from public.suivi_livraisons where jeton_chauffeur = p_jeton and statut = 'livree') then
    raise exception 'Livraison introuvable, pas encore démarrée ou annulée';
  end if;
  perform public.suivi_menage();
  return 'livree';
end $$;

-- ---------- Client (lien secret) ---------------------------------------
-- p_depuis : le téléphone ne redemande que les points nouveaux, pour consommer peu de données.
create or replace function public.suivi_client_voir(p_jeton text, p_depuis timestamptz default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('reference', s.reference, 'client_nom', s.client_nom, 'chargement', s.chargement, 'destination', s.destination,
    'dest_lat', s.dest_lat, 'dest_lng', s.dest_lng, 'chauffeur', split_part(s.chauffeur_nom, ' ', 1), 'camion', s.camion,
    'statut', case when s.statut = 'en_route' and s.expire_le < now() then 'expiree' else s.statut end,
    'en_pause', s.en_pause, 'parti_le', s.parti_le, 'arrive_le', s.arrive_le,
    'lat', case when v.ok then s.lat end, 'lng', case when v.ok then s.lng end, 'precision_m', case when v.ok then s.precision_m end,
    'position_le', case when v.ok then s.position_le end,
    'age_s', case when v.ok then extract(epoch from now() - s.position_le)::int end,
    'trace', case when v.ok then coalesce((select jsonb_agg(jsonb_build_array(q.lat, q.lng) order by q.pris_le)
        from (select lat, lng, pris_le from public.suivi_points where livraison_id = s.id
                and (p_depuis is null or pris_le > p_depuis) order by pris_le desc limit 3000) q), '[]'::jsonb) else '[]'::jsonb end)
  from public.suivi_livraisons s, lateral (select s.statut = 'en_route' and s.expire_le > now() as ok) v
  where s.jeton_client = p_jeton;
$$;

-- Adresses de notification acceptées : seulement les services officiels des navigateurs.
create or replace function public.suivi_adresse_ok(p text) returns boolean
language sql immutable as $$
  select length(p) < 1000 and p ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/';
$$;

create or replace function public.suivi_me_prevenir(p_jeton text, p_adresse text) returns void
language plpgsql security definer set search_path = public as $$
declare i uuid;
begin
  if not public.suivi_adresse_ok(p_adresse) then raise exception 'Adresse de notification refusée'; end if;
  select id into i from public.suivi_livraisons where jeton_client = p_jeton and statut in ('prevue','en_route');
  if i is null then raise exception 'Lien inconnu ou livraison terminée'; end if;
  if (select count(*) from public.suivi_abonnes where livraison_id = i) >= 10 then raise exception 'Trop de téléphones à prévenir'; end if;
  insert into public.suivi_abonnes values (i, p_adresse) on conflict do nothing;
end $$;

-- Client pro connecté à son espace : ses livraisons, et seulement les siennes.
create or replace function public.suivi_mes_livraisons() returns table (reference text, statut text, jeton_client text, parti_le timestamptz, arrive_le timestamptz)
language sql stable security definer set search_path = public as $$
  select s.reference, s.statut, s.jeton_client, s.parti_le, s.arrive_le
  from public.suivi_livraisons s join public.clients c on c.id = s.client_id
  where c.user_id = auth.uid() and auth.uid() is not null
  order by s.cree_le desc limit 50;
$$;

-- ---------- Envoi des notifications (fonction serveur suivi-depart seulement) ----
-- Donne chaque adresse une seule fois : un client n'est pas prévenu deux fois du même départ.
create or replace function public.suivi_a_prevenir(p_jeton text) returns setof text
language sql security definer set search_path = public as $$
  update public.suivi_abonnes a set prevenu_le = now() from public.suivi_livraisons s
  where s.id = a.livraison_id and s.jeton_chauffeur = p_jeton and s.statut = 'en_route' and a.prevenu_le is null
  returning a.adresse;
$$;

-- ---------- Qui peut appeler quoi --------------------------------------
revoke execute on function public.suivi_menage(), public.suivi_creer(jsonb), public.suivi_terminer(uuid,text), public.suivi_chauffeur_voir(text),
  public.suivi_demarrer(text,boolean), public.suivi_pause(text,boolean), public.suivi_positions(text,jsonb), public.suivi_livrer(text),
  public.suivi_client_voir(text,timestamptz), public.suivi_adresse_ok(text), public.suivi_me_prevenir(text,text),
  public.suivi_mes_livraisons(), public.suivi_a_prevenir(text) from public, anon, authenticated;
grant execute on function public.suivi_chauffeur_voir(text), public.suivi_demarrer(text,boolean), public.suivi_pause(text,boolean),
  public.suivi_positions(text,jsonb), public.suivi_livrer(text), public.suivi_client_voir(text,timestamptz),
  public.suivi_me_prevenir(text,text) to anon, authenticated;
grant execute on function public.suivi_creer(jsonb), public.suivi_terminer(uuid,text), public.suivi_mes_livraisons() to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.suivi_a_prevenir(text) to service_role;
  end if;
end $$;

select 'suivi GPS installé' as resultat;
