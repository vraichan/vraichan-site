// Fonction serveur Supabase « recu-paiement » : confirme au client la réception de son paiement.
//  - E-mail automatique (si le client a donné son e-mail) : accusé de réception + détail du devis
//    (produits, total, déjà payé, reste) + lien vers le devis et vers le reçu.
//  - Renvoie aussi le numéro WhatsApp du client et le message de confirmation prêt à envoyer.
// Appelée par « paiement-webhook » (paiement Wave confirmé) et par l'espace gérant (« Paiement reçu »).
// Secret à ajouter dans Supabase > Edge Functions > Secrets : RESEND_API_KEY (clé API Resend).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const F = (n: unknown) => Math.round(Number(n || 0)).toLocaleString("fr-FR").replace(/[  ]/g, " ") + " F CFA";
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

// Numéro ivoirien au format international (225 + 10 chiffres), sinon null.
function numeroWhatsApp(t: unknown) {
  let d = String(t ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 10) d = "225" + d;
  return /^225\d{10}$/.test(d) ? d : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erreur: "Méthode non autorisée" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const jeton = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const admin = createClient(url, service);

  // Autorisé : la fonction paiement-webhook (clé de service) ou un membre de l'équipe VRAICHAN connecté.
  if (jeton !== service) {
    const user = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${jeton}` } } });
    const { data: equipe } = await user.rpc("est_equipe");
    if (equipe !== true) return json({ erreur: "Réservé à VRAICHAN" }, 403);
  }

  let corps: { commande_id?: string; montant?: number };
  try { corps = await req.json(); } catch { return json({ erreur: "Requête invalide" }, 400); }
  if (!corps.commande_id) return json({ erreur: "commande_id manquant" }, 400);

  const { data: c, error } = await admin.from("commandes")
    .select("id, numero, montant_total, devis_pdf_url, detail, clients(raison_sociale, nom_contact, email, telephone, whatsapp), lignes_commande(designation, quantite, unite, prix_unitaire, montant)")
    .eq("id", corps.commande_id).maybeSingle();
  if (error || !c) return json({ erreur: "Commande introuvable" }, 404);

  const { data: ps } = await admin.from("paiements").select("montant, mode, date_paiement").eq("commande_id", c.id).order("date_paiement");
  const paye = (ps || []).reduce((s, p) => s + Number(p.montant), 0);
  const dernier = (ps || []).at(-1);
  const recu = Number(corps.montant) || Number(dernier?.montant) || 0;
  const total = Number(c.montant_total) || 0;
  const reste = Math.max(total - paye, 0);
  // deno-lint-ignore no-explicit-any
  const cl: any = c.clients || {};
  const nom = cl.nom_contact || cl.raison_sociale || "Madame, Monsieur";
  const lienRecu = `https://vraichan.com/recu.html?c=${c.id}`;

  // Lignes du devis : celles de la commande, sinon celles de la demande faite sur le site ou l'appli.
  let lignes = (c.lignes_commande || []).map((l: any) =>
    `<tr><td>${esc(l.designation)}</td><td align="right">${esc(l.quantite)} ${esc(l.unite)}</td><td align="right">${F(l.prix_unitaire)}</td><td align="right">${F(l.montant)}</td></tr>`).join("");
  if (!lignes) {
    const d: any = c.detail || {};
    lignes = (d.lignes || []).map((l: any) =>
      `<tr><td colspan="4">${Array.isArray(l) ? esc(l[0]) + " : " + esc(l[1]) : esc(typeof l === "object" ? JSON.stringify(l) : l)}</td></tr>`).join("");
  }

  const objet = `VRAICHAN – Paiement reçu pour la commande ${c.numero}`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1d2521">
<div style="background:#1B7F3B;color:#fff;padding:16px 20px;border-radius:10px 10px 0 0"><b style="font-size:22px;letter-spacing:2px">VRAICHAN</b><br><span style="font-size:12px">Matériaux BTP · Vivrier · Voyages · Abidjan</span></div>
<div style="background:#fff;border:1px solid #e1e6e3;border-top:0;padding:20px;border-radius:0 0 10px 10px">
<h2 style="color:#12592A;font-size:18px;margin:0 0 12px">Paiement bien reçu, merci !</h2>
<p>Bonjour ${esc(nom)},</p>
<p>VRAICHAN SARL confirme la réception de votre paiement de <b>${F(recu)}</b> pour la commande <b>${esc(c.numero)}</b>.</p>
<h3 style="font-size:15px;color:#12592A;margin:18px 0 6px">Votre devis</h3>
<table width="100%" cellpadding="6" style="border-collapse:collapse;font-size:13px">
<tr style="background:#f3f5f4"><th align="left">Produit</th><th align="right">Quantité</th><th align="right">Prix unitaire</th><th align="right">Montant</th></tr>
${lignes}
<tr style="border-top:1px solid #e1e6e3"><td colspan="3"><b>Total de la commande</b></td><td align="right"><b>${total ? F(total) : "à chiffrer"}</b></td></tr>
<tr><td colspan="3">Déjà payé</td><td align="right">${F(paye)}</td></tr>
<tr><td colspan="3"><b>Reste à payer</b></td><td align="right"><b>${F(reste)}</b></td></tr>
</table>
<p style="margin:20px 0">${c.devis_pdf_url ? `<a href="${esc(c.devis_pdf_url)}" style="background:#F28C28;color:#fff;padding:11px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Voir le devis</a> &nbsp; ` : ""}<a href="${lienRecu}" style="color:#12592A;font-weight:bold">Voir mon reçu</a></p>
<p style="font-size:13px">Une question sur votre commande ? Répondez simplement à cet e-mail ou écrivez-nous sur WhatsApp.</p>
<p style="font-size:13px">Cordialement,<br><b>VRAICHAN SARL</b></p>
<hr style="border:0;border-top:1px solid #e1e6e3">
<p style="font-size:12px;color:#6b7570">WhatsApp 07 58 86 68 86 · Fixe 27 22 49 82 31 · contact@vraichan.com · vraichan.com</p>
</div></div>`;

  // E-mail
  let email = "absent";
  if (cl.email && /@/.test(cl.email)) {
    const cle = Deno.env.get("RESEND_API_KEY");
    if (!cle) email = "non_configure";
    else {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: "VRAICHAN SARL <contact@vraichan.com>", to: [cl.email], reply_to: "contact@vraichan.com", subject: objet, html }),
      });
      email = r.ok ? "envoye" : "echec";
      if (!r.ok) console.error("Resend", r.status, await r.text());
    }
  }

  // WhatsApp : message prêt à envoyer au numéro du client.
  const tel = numeroWhatsApp(cl.whatsapp) || numeroWhatsApp(cl.telephone);
  const texte = `Bonjour ${nom},\n\nVRAICHAN SARL confirme la réception de votre paiement de ${F(recu)} pour la commande ${c.numero}.` +
    (total ? ` Total : ${F(total)}, reste à payer : ${F(reste)}.` : "") +
    (c.devis_pdf_url ? `\nVotre devis : ${c.devis_pdf_url}` : "") +
    `\nVotre reçu : ${lienRecu}\n\nMerci pour votre confiance.\ncontact@vraichan.com`;

  return json({ email, whatsapp: tel ? { numero: tel, texte, lien: `https://wa.me/${tel}?text=${encodeURIComponent(texte)}` } : null });
});
