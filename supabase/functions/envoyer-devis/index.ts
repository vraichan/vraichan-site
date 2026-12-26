// Fonction serveur Supabase « envoyer-devis » : envoie au client, par mail, le devis qu'il vient de demander sur le site ou l'appli.
// PRÉPARÉE LE 26/12/2026, PAS INSTALLÉE : attend l'accord du gérant et la clé Resend (déjà utilisée pour les mails de compte).
// À appeler par un déclencheur de la base (Database Webhook sur l'ajout d'une ligne dans « commandes »), jamais par le navigateur :
// personne ne peut donc s'en servir pour écrire à n'importe qui.
//   supabase functions deploy envoyer-devis --no-verify-jwt
// Secrets : RESEND_API_KEY (clé Resend), DEVIS_CLE (mot au hasard, mis aussi dans l'en-tête « x-devis-cle » du déclencheur).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rep = (t: string, s = 200) => new Response(t, { status: s });

Deno.serve(async (req) => {
  const cle = Deno.env.get("DEVIS_CLE");
  if (!cle || req.headers.get("x-devis-cle") !== cle) return rep("Réservé à VRAICHAN", 403);
  const { record } = await req.json().catch(() => ({ record: null }));
  if (!record?.id) return rep("Commande manquante", 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: c } = await admin.from("commandes")
    .select("id, numero, statut, canal, detail, devis_pdf_url, clients(nom_contact, email)").eq("id", record.id).maybeSingle();
  // deno-lint-ignore no-explicit-any
  const cl: any = c?.clients;
  if (!c || c.statut !== "devis" || !["site", "appli"].includes(c.canal) || !cl?.email) return rep("Rien à envoyer");
  // deno-lint-ignore no-explicit-any
  const d: any = c.detail ?? {};
  const lignes = (d.lignes ?? []).map((l: string[]) =>
    `<tr><td style="padding:7px;border-bottom:1px solid #e1e6e3">${esc(l[0])}</td><td align="right" style="padding:7px;border-bottom:1px solid #e1e6e3">${esc(l[1])}</td></tr>`).join("");
  const details = (d.details ?? []).filter((x: string) => !/^Réponse à envoyer/.test(x)).map((x: string) => `<li>${esc(x)}</li>`).join("");
  // Le lien du devis n'est gardé que s'il mène à notre propre page.
  const lien = String(c.devis_pdf_url ?? "").startsWith("https://vraichan.github.io/vraichan-app/devis.html#") ? c.devis_pdf_url : null;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1d2521">
<p>Bonjour ${esc(cl.nom_contact)},</p><p>Nous avons bien reçu votre demande <b>${esc(c.numero)}</b>.</p>
<table width="100%" style="border-collapse:collapse;font-size:14px">${lignes}</table>${details ? `<ul>${details}</ul>` : ""}
${lien ? `<p><a href="${esc(lien)}" style="background:#f09a3e;color:#182416;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Voir mon devis</a></p>` : ""}
<p>Nous confirmons le prix, le stock et la livraison avant votre paiement.</p>
<p>VRAICHAN SARL<br>WhatsApp 05 64 16 04 29 / 07 58 86 68 86 · Fixe 27 22 49 82 31 · contact@vraichan.com</p></div>`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json", "Idempotency-Key": `devis-${c.id}` },
    body: JSON.stringify({ from: "VRAICHAN SARL <contact@vraichan.com>", to: [cl.email], bcc: ["contact@vraichan.com"], reply_to: "contact@vraichan.com", subject: `VRAICHAN – Votre devis ${c.numero}`, html }),
  });
  if (!r.ok) { console.error("Resend", r.status, await r.text()); return rep("Mail non envoyé", 502); }
  return rep("Mail envoyé");
});
