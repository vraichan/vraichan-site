// Réglages de l'espace client VRAICHAN.
// Les deux valeurs Supabase sont PUBLIQUES par conception (la sécurité est assurée par les règles RLS
// de supabase/comptes-pro.sql). Ne jamais mettre ici une clé secrète (service_role, clé Wave, clé CinetPay).
window.VRAICHAN_COMPTES = {
  SUPABASE_URL: "https://kcudisouwysvjtuqhlvq.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_VwjiChOrS1XuZmRjbB8-uw_2pnTVVNl",  // clé publique (publishable)
  PAIEMENT_ACTIF: false,     // passer à true quand le compte marchand (Wave ou CinetPay) est branché
  PAIEMENT_NOM: "Wave",      // nom affiché sur le bouton
  RIB: "",                  // ne rien mettre ici : les coordonnées bancaires sont saisies dans gestion.html (table infos_virement, clients validés seulement)
  ORDRE_CHEQUE: "VRAICHAN SARL",
  WHATSAPP: "2250758866886",
  FIXE: "27 22 49 82 31",
  EMAIL: "contact@vraichan.com"
};
