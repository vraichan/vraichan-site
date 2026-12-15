// Fonction serveur Supabase « paiement-webhook » : reçoit la confirmation de l'opérateur et crédite la commande.
// A déployer SANS vérification de jeton (l'opérateur n'a pas de compte VRAICHAN) :
//   supabase functions deploy paiement-webhook --no-verify-jwt
// Secrets : PAIEMENT_FOURNISSEUR, WAVE_WEBHOOK_SECRET (Wave) ou CINETPAY_APIKEY + CINETPAY_SITE_ID (CinetPay).
// Rien n'est crédité sans preuve : signature Wave vérifiée, ou statut relu chez CinetPay.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ok = (t = "ok", s = 200) => new Response(t, { status: s });

async function hmacHex(secret: string, message: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function egal(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// Après un paiement confirmé : e-mail de confirmation au client, avec le devis (fonction « recu-paiement »).
// deno-lint-ignore no-explicit-any
async function envoyerRecu(admin: any, paiementEnLigne: string, montant: number) {
  try {
    const { data } = await admin.from("paiements_en_ligne").select("commande_id").eq("id", paiementEnLigne).maybeSingle();
    if (!data?.commande_id) return;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    await fetch(Deno.env.get("SUPABASE_URL") + "/functions/v1/recu-paiement", {
      method: "POST",
      headers: { Authorization: `Bearer ${service}`, apikey: service, "Content-Type": "application/json" },
      body: JSON.stringify({ commande_id: data.commande_id, montant }),
    });
  } catch (e) { console.error("recu-paiement", e); } // le paiement reste crédité même si l'e-mail échoue
}

Deno.serve(async (req) => {
  if (req.method === "GET") return ok(); // CinetPay teste l'adresse avec un GET
  const fournisseur = (Deno.env.get("PAIEMENT_FOURNISSEUR") || "").toLowerCase();
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const brut = await req.text();

  if (fournisseur === "wave") {
    // En-tête Wave-Signature : t=<horodatage>,v1=<hmac hex>[,v1=…] ; HMAC-SHA256(secret, t + corps brut)
    const entete = req.headers.get("Wave-Signature") || "";
    let t = ""; const v1: string[] = [];
    for (const part of entete.split(",")) {
      const [k, v] = part.split("=");
      if (k === "t") t = v; else if (k === "v1" && v) v1.push(v);
    }
    if (!t || !v1.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return ok("signature absente ou expirée", 401);
    const attendu = await hmacHex(Deno.env.get("WAVE_WEBHOOK_SECRET")!, t + brut);
    if (!v1.some((s) => egal(s, attendu))) return ok("signature invalide", 401);

    const ev = JSON.parse(brut);
    if (ev.type === "checkout.session.completed" && ev.data?.payment_status === "succeeded" && ev.data?.currency === "XOF") {
      const { error } = await admin.rpc("confirmer_paiement_en_ligne", {
        p_paiement: ev.data.client_reference, p_ref: ev.data.transaction_id ?? ev.data.id, p_montant: Math.round(Number(ev.data.amount)),
      });
      if (error) { console.error(error); return ok("erreur", 500); }
      await envoyerRecu(admin, ev.data.client_reference, Math.round(Number(ev.data.amount)));
    }
    return ok();
  }

  if (fournisseur === "cinetpay") {
    // CinetPay envoie cpm_trans_id ; on relit le vrai statut chez CinetPay avant de créditer.
    const p = new URLSearchParams(brut);
    let trans = p.get("cpm_trans_id");
    if (!trans) { try { trans = JSON.parse(brut).cpm_trans_id; } catch { /* corps non JSON */ } }
    if (!trans) return ok("transaction manquante", 400);
    const r = await fetch("https://api-checkout.cinetpay.com/v2/payment/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apikey: Deno.env.get("CINETPAY_APIKEY"), site_id: Deno.env.get("CINETPAY_SITE_ID"), transaction_id: trans }),
    });
    const d = await r.json();
    if (d?.data?.status === "ACCEPTED" && (d.data.currency ?? "XOF") === "XOF") {
      const { error } = await admin.rpc("confirmer_paiement_en_ligne", {
        p_paiement: trans, p_ref: d.data.operator_id ?? d.data.payment_method ?? null, p_montant: Math.round(Number(d.data.amount)),
      });
      if (error) { console.error(error); return ok("erreur", 500); }
      await envoyerRecu(admin, trans, Math.round(Number(d.data.amount)));
    } else if (d?.data?.status === "REFUSED") {
      await admin.from("paiements_en_ligne").update({ statut: "echoue" }).eq("id", trans).eq("statut", "en_cours");
    }
    return ok();
  }

  return ok("non configuré", 503);
});
