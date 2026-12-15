-- Ciment Bélier : paliers 10-19 t / 20-39 t / 40 t et plus (prix TTC validés le 15/12/2026)
-- Marge par tonne avant ristourne : 7 000 F (10-19 t), 5 000 F (20-39 t), 2 000 F (40 t et plus).
update public.produits set nom = 'Ciment Bélier Extra CEM II 42.5 – 10 à 19 t', prix_reference = 85000, quantite_min = 10 where id = 'f592e596-49f8-4e01-8d96-74ce3479a031';
update public.produits set nom = 'Ciment Bélier Fangah CEM V 32.5 – 10 à 19 t', prix_reference = 79000, quantite_min = 10 where id = '0cb7ee59-e1ef-490b-92a7-1d1cfa176f36';
update public.produits set nom = 'Ciment Bélier SuperBric CEM I 52.5 – 10 à 19 t', prix_reference = 101250, quantite_min = 10 where id = '961675da-b778-4e7a-9c23-a8ef494072b7';
insert into public.produits (categorie, famille, marque, nom, unite, prix_reference, quantite_min, actif, ordre, commande_pro)
select v.* from (values
  ('BTP','Ciment','Bélier','Ciment Bélier Extra CEM II 42.5 – camion complet (40 t et plus)','tonne',80000::numeric,40::numeric,true,11,true),
  ('BTP','Ciment','Bélier','Ciment Bélier Fangah CEM V 32.5 – camion complet (40 t et plus)','tonne',74000::numeric,40::numeric,true,12,true),
  ('BTP','Ciment','Bélier','Ciment Bélier Extra CEM II 42.5 – 20 à 39 t','tonne',83000::numeric,20::numeric,true,13,true),
  ('BTP','Ciment','Bélier','Ciment Bélier Fangah CEM V 32.5 – 20 à 39 t','tonne',77000::numeric,20::numeric,true,14,true),
  ('BTP','Ciment','Bélier','Ciment Bélier SuperBric CEM I 52.5 – 20 t et plus','tonne',99000::numeric,20::numeric,true,15,true)
) as v(categorie,famille,marque,nom,unite,prix_reference,quantite_min,actif,ordre,commande_pro)
where not exists (select 1 from public.produits p where p.nom = v.nom);
