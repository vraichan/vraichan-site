// Fonction serveur Supabase « suivi-depart » : prévient le client que son camion est parti.
// Appelée par le téléphone du chauffeur juste après le départ, avec son lien secret. Chaque téléphone est prévenu une seule fois.
//   supabase functions deploy suivi-depart --no-verify-jwt
// Secrets : VAPID_PRIVEE (clé au format JWK), VAPID_PUBLIQUE (la même que dans suivi/config.js).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { prevenir } from "./push.js";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const { jeton } = await req.json().catch(() => ({}));
  if (typeof jeton !== "string" || !/^[0-9a-f]{32}$/.test(jeton)) return json({ erreur: "Lien inconnu" }, 400);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data, error } = await admin.rpc("suivi_a_prevenir", { p_jeton: jeton });
  if (error) { console.error(error); return json({ erreur: "Base indisponible" }, 500); }
  const n = await prevenir(data ?? [], JSON.parse(Deno.env.get("VAPID_PRIVEE")!), Deno.env.get("VAPID_PUBLIQUE")!, "mailto:contact@vraichan.com");
  return json({ prevenus: n });
});
