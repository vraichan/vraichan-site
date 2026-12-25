# Suivi GPS des livraisons (version d'essai du 25/12/2026)

État : base installée et pages en ligne le 25/12/2026 pour un essai entre nous. **Rien n'est relié au site ni à l'appli des clients ; l'ouverture attend l'ARTCI et l'accord du gérant.**

## Le parcours
1. VRAICHAN prépare la livraison sur `suivi/equipe.html` (même connexion que gestion.html) et envoie son lien au chauffeur sur WhatsApp.
2. Le chauffeur coche son accord et touche « Je démarre la livraison ».
3. Le client est prévenu : message WhatsApp prêt, en un toucher du chauffeur, et notification automatique s'il l'a demandée sur sa page (Android).
4. Le client suit le camion avec son lien secret `suivi/#…`. Pas de compte ni d'appli à installer.
5. « Livraison terminée » : le partage s'arrête et les positions sont effacées. Sans cela, arrêt automatique après 24, 48 ou 72 heures.

## Fichiers
- Ici : `suivi/` (pages), `supabase/suivi-gps.sql` (installation), `supabase/suivi-gps-retrait.sql` (retrait), `supabase/functions/suivi-depart` (notification).
- Dépôt vraichan-app, branche `suivi-gps` : `chauffeur/` (appli Android du chauffeur) et `essais-suivi/` (essais, `integration-appli.patch`, `integration-site.patch`).

## Ouvrir, une fois l'accord du gérant donné, dans cet ordre
1. Base : lancer `suivi-gps.sql` dans SQL Editor. Rien d'existant n'est modifié.
2. Notifications (facultatif, gratuit) : créer une paire de clés VAPID, mettre `VAPID_PRIVEE` et `VAPID_PUBLIQUE` dans les secrets, déployer `suivi-depart` sans vérification JWT, écrire la clé publique dans `suivi/config.js`.
3. Essai entre nous sur de vrais téléphones, avec une livraison fictive.
4. Dossier ARTCI (loi 2013-450, art. 5 et 7 : sans doute une autorisation, base hébergée en Irlande), signé par le gérant, avant les vrais chauffeurs et clients.
5. Appliquer les deux `integration-….patch` (liens dans l'appli des clients et dans gestion.html).

## ARTCI, point du 25/12/2026
- Demande signée envoyée par mail à info-apdp@artci.ci depuis contact@vraichan.com.
- Compte CERTINUM créé (certinumapdp.ci, contact@vraichan.com). Demande « transfert hors CEDEAO » remplie, gardée en brouillon.
- Elle n'est transmise qu'après paiement : 200 000 F, une seule tranche. Rien payé. Décision du gérant.

## Limites connues
- Navigateur du chauffeur (Android ou iPhone) : la page doit rester ouverte, écran allumé. Écran éteint : seulement avec l'appli Chauffeur, Android.
- iPhone du client : la carte marche, mais pas la notification automatique ; le message WhatsApp la remplace.
- Certains téléphones coupent les applis pour économiser la batterie : régler l'appli Chauffeur sur « sans restriction ».
- Téléphone éteint, sans batterie ou forfait épuisé : plus de position ; le trajet manquant part au retour du réseau.
- Carte OpenStreetMap : gratuite, sans garantie de service. Si le volume grandit, changer `CARTE` dans `suivi/config.js`.
