# Bélier : prix du 24/12/2026 (accord du gérant)

Prix usine + 4 000 F/t, dès 20 t, avec le camion du client. Saisi dans `gestion.html`, « Prix des produits commandables en ligne ».

- Extra CEM II 42.5 (32bdbc09) : 83 000 → 82 000 F/t. Fangah CEM V 32.5 (ada2265d) : 77 000 → 76 000 F/t.
- Lignes « camion complet (40 t et plus) » (e199582e à 80 000, 0603d283 à 74 000) : retirées (actif et commande en ligne décochés).
- Dans la base, le nom reste « 20 à 39 t » ; `js/compte.js` l'affiche « 20 t et plus ». Pour le renommer : `update public.produits set nom = replace(nom, '20 à 39 t', '20 t et plus') where id in ('32bdbc09-cc70-4704-8fd2-cd061c1e992c', 'ada2265d-1b3e-4a02-a5a1-f1c5c8f53d81');`

Retour arrière : remettre les anciens prix et recocher les deux lignes 40 t.
