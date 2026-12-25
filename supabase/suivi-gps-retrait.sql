-- Retire tout le suivi GPS (tables et fonctions suivi_…). Les commandes, clients et prix ne sont pas touchés.
drop function if exists public.suivi_menage(), public.suivi_creer(jsonb), public.suivi_terminer(uuid,text), public.suivi_chauffeur_voir(text),
  public.suivi_demarrer(text,boolean), public.suivi_pause(text,boolean), public.suivi_positions(text,jsonb), public.suivi_livrer(text),
  public.suivi_client_voir(text,timestamptz), public.suivi_adresse_ok(text), public.suivi_me_prevenir(text,text),
  public.suivi_mes_livraisons(), public.suivi_a_prevenir(text);
drop table if exists public.suivi_points, public.suivi_abonnes, public.suivi_livraisons;
select 'suivi GPS retiré' as resultat;
