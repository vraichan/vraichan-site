// Réglages du suivi des livraisons. Les valeurs Supabase sont publiques par conception (voir js/config-comptes.js) :
// la sécurité vient des liens secrets et des fonctions suivi_… de supabase/suivi-gps.sql.
window.SUIVI = {
  URL: "https://kcudisouwysvjtuqhlvq.supabase.co",
  CLE: "sb_publishable_VwjiChOrS1XuZmRjbB8-uw_2pnTVVNl",
  PAGE: "https://vraichan.com/suivi/",      // adresse mise dans les liens envoyés
  VAPID_PUBLIQUE: "",                        // clé publique des notifications ; vide = bouton « Me prévenir » caché
  CARTE: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",   // carte gratuite, usage modéré, sans garantie de service
  CREDIT: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  WHATSAPP: "2250758866886",
  FIXE: "+2252722498231"
};
