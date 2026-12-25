-- INSTALLÉ le 25/12/2026 à 23 h 35 (accord du gérant). Dépôt privé des preuves de paiement, comptes pro validés seulement.
-- Branché dans js/compte.js (« Envoyer la preuve ») et js/gestion.js (« Voir la preuve »). Peut être relancé.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('preuves', 'preuves', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;
-- Le client dépose dans son dossier : <son identifiant>/<référence>-<date>.pdf. Il ne peut ni remplacer ni effacer.
drop policy if exists preuves_depot on storage.objects;
create policy preuves_depot on storage.objects for insert to authenticated with check (
  bucket_id = 'preuves' and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.clients c where c.user_id = auth.uid() and c.statut = 'valide'));
drop policy if exists preuves_lecture on storage.objects;
create policy preuves_lecture on storage.objects for select to authenticated using (
  bucket_id = 'preuves' and (public.est_equipe() or (storage.foldername(name))[1] = auth.uid()::text));
