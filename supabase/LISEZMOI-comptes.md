# Comptes clients pro, crédit et paiement en ligne – VRAICHAN

## Ce qui est en ligne
- **vraichan.com/compte.html** : ouverture de compte pro (quincaillerie, chantier, revendeur…), puis espace client : plafond, crédit utilisé, crédit disponible, commandes, paiements.
- **vraichan.com/gestion.html** : réservé à VRAICHAN (valider un compte, fixer plafond et délai, confirmer / livrer / annuler une commande, enregistrer un paiement reçu, changer les prix).
- Tant que la base n'est pas branchée, le formulaire d'ouverture envoie la demande par WhatsApp au 07 58 86 68 86.

## Brancher la base (une fois, gratuit, ~15 min) – à faire par le gérant
1. Créer un compte sur supabase.com (bouton « Continue with GitHub » avec le compte GitHub **vraichan**).
2. New project : nom `vraichan`, région la plus proche (Europe), mot de passe de base à garder.
3. SQL Editor > New query : coller tout `supabase/comptes-pro.sql` > Run. Ce fichier s'ajoute à la base VRAICHAN existante (clients, commandes, lignes_commande, paiements, produits, equipe) : il ajoute des colonnes, des vues et des fonctions, sans supprimer ni modifier de données. Il peut être relancé.
4. Authentication > Providers > Email : désactiver « Confirm email » (VRAICHAN valide chaque compte à la main).
5. Authentication > URL Configuration : Site URL = `https://vraichan.com`.
6. Project Settings > API : copier **Project URL** et la clé **anon public** dans `js/config-comptes.js`.
   Ne jamais copier la clé `service_role` dans le site.
7. Créer votre propre compte sur vraichan.com/compte.html avec contact@vraichan.com, puis dans SQL Editor :
   `insert into public.equipe (user_id, nom, role) select id, 'Nice (gérant)', 'gerant' from auth.users where email = 'contact@vraichan.com' on conflict (user_id) do update set role = 'gerant';` (seul le rôle « gerant » peut fixer un plafond de crédit)

## Brancher le paiement (quand le compte marchand est ouvert)
1. Edge Functions : créer `paiement` et `paiement-webhook` avec le code des dossiers `supabase/functions/…`
   (`paiement-webhook` sans vérification JWT).
2. Edge Functions > Secrets :
   - Wave : `PAIEMENT_FOURNISSEUR=wave`, `WAVE_API_KEY`, `WAVE_WEBHOOK_SECRET`
     (Wave Business Portal > Developers ; webhook vers `https://<projet>.supabase.co/functions/v1/paiement-webhook`, événement `checkout.session.completed`).
   - CinetPay : `PAIEMENT_FOURNISSEUR=cinetpay`, `CINETPAY_APIKEY`, `CINETPAY_SITE_ID`.
3. Faire un paiement test de 100 F, vérifier qu'il apparaît « Reçu » dans gestion.html.
4. Dans `js/config-comptes.js` : `PAIEMENT_ACTIF: true`.

## Comment marche le crédit
- Un compte est créé « en attente », plafond 0 F. Aucun crédit n'est accordé automatiquement.
- Le client commande à crédit seulement si : compte validé, aucune échéance dépassée, et total ≤ crédit disponible.
- Le total est recalculé par la base à partir des prix de la table `produits` (le client ne peut pas le modifier). Seuls les produits cochés « commandable en ligne » (colonne `commande_pro`) et ayant un prix peuvent être commandés depuis l'espace client ; au départ, les 4 lignes de ciment Dangote aux prix du 14/12/2026.
- Une commande d'un compte pro arrive dans `commandes` avec le statut « devis » et le canal « site », ses lignes dans `lignes_commande` ; les paiements dans `paiements` ; les paiements Wave en attente dans `paiements_en_ligne`.
- Un client ne peut pas créer lui-même une commande à crédit directement dans la table : seulement par l'espace client, qui applique les règles.
- L'échéance démarre à la livraison (bouton « Livrée ») : date de livraison + délai du client.
- Une seule échéance dépassée bloque toute nouvelle commande à crédit jusqu'au paiement.
- Un paiement en ligne n'est compté qu'après confirmation signée de l'opérateur.

## Règles de crédit validées le 14/12/2026 (appliquées par la base)
1. Compte ouvert à 0 F de crédit ; dossier vérifié (RCCM, DFE, CNI du gérant).
2. Pas de crédit avant 2 commandes payées comptant ; premier plafond 1 000 000 F au plus.
3. Paiement 7 jours après livraison (échéance calculée à « Livrée »).
4. Plafond au-delà de 2 000 000 F : chèque de garantie obligatoire (champ dans la page de gestion).
5. Crédit bloqué dès le 1er jour de retard ; toute commande refusée à 15 jours de retard.
6. Crédit total de tous les clients limité à 5 000 000 F.
Les seuils sont dans la table `parametres` (modifiables seulement depuis Supabase > SQL Editor).

## Moyens de règlement
Wave (bouton « Payer avec Wave » une fois le compte marchand branché), virement bancaire et chèque à l'ordre de VRAICHAN SARL.
Le client choisit son moyen à la commande. Virement et chèque sont encaissés à la main : bouton « Paiement reçu » dans la page de gestion.
Pour afficher le RIB aux clients, le mettre dans `RIB` de `js/config-comptes.js` (un RIB n'est pas secret, mais c'est au gérant de décider de l'afficher).
