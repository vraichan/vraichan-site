// Réglages de l'espace client VRAICHAN.
// Les deux valeurs Supabase sont PUBLIQUES par conception (la sécurité est assurée par les règles RLS
// de supabase/schema.sql). Ne jamais mettre ici une clé secrète (service_role, clé Wave, clé CinetPay).
window.VRAICHAN_COMPTES = {
  SUPABASE_URL: "",          // ex. "https://abcdefgh.supabase.co"  (Supabase > Project Settings > API)
  SUPABASE_ANON_KEY: "",     // clé « anon public »
  PAIEMENT_ACTIF: false,     // passer à true quand le compte marchand (Wave ou CinetPay) est branché
  PAIEMENT_NOM: "Wave",      // nom affiché sur le bouton
  RIB: "",                  // RIB VRAICHAN affiché pour les virements (vide = envoyé sur demande par WhatsApp)
  ORDRE_CHEQUE: "VRAICHAN SARL",
  WHATSAPP: "2250758866886",
  FIXE: "27 22 49 82 31",
  EMAIL: "contact@vraichan.com"
};
