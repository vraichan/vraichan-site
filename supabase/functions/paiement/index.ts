// Fonction serveur Supabase « paiement » : démarre un paiement en ligne pour une commande du client connecté.
// Les clés secrètes ne sont JAMAIS dans le code : elles se mettent dans Supabase > Edge Functions > Secrets.
//   PAIEMENT_FOURNISSEUR = "wave" ou "cinetpay"
//   Wave     : WAVE_API_KEY
//   CinetPay : CINETPAY_APIKEY, CINETPAY_SITE_ID
// SUPABASE_URL, SUPABASE_ANON_KEY et SUPABASE_SERVICE_ROLE_KEY sont fournis automatiquement par Supabase.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

// Pages autorisées pour le retour après paiement (évite qu'un lien piégé redirige ailleurs)
const RETOURS_OK = ["https://vraichan.com/", "https://www.vraichan.com/", "https://vraichan.github.io/"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erreur: "Méthode non autorisée" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const fournisseur = (Deno.env.get("PAIEMENT_FOURNISSEUR") || "").toLowerCase();
  if (!["wave", "cinetpay"].includes(fournisseur)) return json({ erreur: "Paiement en ligne non configuré" }, 503);

  // 1. Qui paie ? (jeton de connexion du client)
  const user = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: u } = await user.auth.getUser();
  if (!u?.user) return json({ erreur: "Connexion requise" }, 401);

  const { commande_id, montant, retour } = await req.json().catch(() => ({}));
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // 2. La commande doit appartenir au client (compte validé) et avoir un reste à payer : contrôlé par la base
  const { data: cl } = await admin.from("clients").select("*").eq("user_id", u.user.id).maybeSingle();
  const { data: c } = cl ? await admin.from("commandes").select("*").eq("id", commande_id).eq("client_id", cl.id).maybeSingle() : { data: null };
  if (!c || c.statut === "annulee") return json({ erreur: "Commande introuvable" }, 404);
  const { data: paye } = await admin.rpc("paye_commande", { p_commande: c.id });
  const reste = Number(c.montant_total) - Number(paye ?? 0);
  let m = Math.round(Number(montant ?? reste));
  if (fournisseur === "cinetpay") m = Math.floor(m / 5) * 5; // CinetPay : multiple de 5
  if (!(m > 0 && m <= reste)) return json({ erreur: "Montant invalide" }, 400);

  const base = typeof retour === "string" && RETOURS_OK.some((p) => retour.startsWith(p))
    ? retour.split("?")[0] : "https://vraichan.com/compte.html";

  // 3. On note le paiement « en cours » ; il ne passera « reçu » que sur confirmation de l'opérateur (webhook)
  const { data: pid, error } = await admin.rpc("creer_paiement_en_ligne", { p_user: u.user.id, p_commande: c.id, p_montant: m });
  if (error || !pid) return json({ erreur: "Enregistrement impossible" }, 500);
  const pa = { id: pid as string };

  try {
    if (fournisseur === "wave") {
      const r = await fetch("https://api.wave.com/v1/checkout/sessions", {
        method: "POST",
        headers: { Authorization: `Bearer ${Deno.env.get("WAVE_API_KEY")}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: String(m), currency: "XOF", client_reference: pa.id,
          success_url: `${base}?paiement=ok`, error_url: `${base}?paiement=echec`,
        }),
      });
      const d = await r.json();
      if (!r.ok || !d.wave_launch_url) throw new Error(JSON.stringify(d));
      await admin.rpc("paiement_en_ligne_ref", { p_paiement: pa.id, p_ref: d.id });
      return json({ url: d.wave_launch_url });
    }

    // CinetPay
    const r = await fetch("https://api-checkout.cinetpay.com/v2/payment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apikey: Deno.env.get("CINETPAY_APIKEY"), site_id: Deno.env.get("CINETPAY_SITE_ID"),
        transaction_id: pa.id, amount: m, currency: "XOF",
        description: `Commande ${c.numero} VRAICHAN`.replace(/[#/$_&]/g, " "),
        notify_url: `${url}/functions/v1/paiement-webhook`,
        return_url: `${base}?paiement=ok`, channels: "ALL", lang: "fr",
        customer_name: cl?.nom_contact ?? "", customer_surname: cl?.raison_sociale ?? "",
        customer_phone_number: cl?.telephone ?? "", customer_email: cl?.email ?? u.user.email ?? "",
        customer_address: cl?.quartier ?? "Abidjan", customer_city: cl?.commune ?? "Abidjan",
        customer_country: "CI", customer_state: "CI", customer_zip_code: "00225",
        metadata: c.numero,
      }),
    });
    const d = await r.json();
    if (String(d.code) !== "201" || !d.data?.payment_url) throw new Error(JSON.stringify(d));
    return json({ url: d.data.payment_url });
  } catch (e) {
    console.error("Erreur opérateur", e);
    await admin.from("paiements_en_ligne").update({ statut: "echoue" }).eq("id", pa.id);
    return json({ erreur: "L'opérateur de paiement n'a pas répondu" }, 502);
  }
});
