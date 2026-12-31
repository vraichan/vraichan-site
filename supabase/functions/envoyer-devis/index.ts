// Fonction serveur Supabase « envoyer-devis » : envoie par mail la demande que le client vient de faire sur le site ou l'appli.
// Écrite le 26/12/2026. Installation : supabase/envois-devis.sql, puis cette fonction (sans vérification JWT), puis le secret RESEND_DEVIS
// (clé Resend limitée à l'envoi, collée par le gérant). Ensuite seulement : ENVOI_MAIL = true dans js/devis.js et dans l'appli.
// Avec un mail : le client reçoit son récapitulatif, contact@ une copie cachée. Sans mail : contact@ seul est prévenu, avec un lien WhatsApp prêt.
// Contre les abus : 40 demandes par jour, 3 par adresse, textes courts, aucun lien venu du visiteur.
const ICI = "contact@vraichan.com", PAGE = "https://vraichan.github.io/vraichan-app/devis.html#";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const rep = (etat: string, s = 200) => new Response(JSON.stringify({ etat }), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const texte = (s: unknown, n: number) => String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, n);
const LIEN = /https?:|www\.|:\/\/|\b[a-z0-9-]{2,}\.(com|net|org|ru|cn|info|biz|xyz|top|io|ly|me|link|site|online|shop)\b/i;

export async function traiter(req: Request, env: (k: string) => string | undefined, f: typeof fetch = fetch): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return rep("refus", 405);
  const brut = await req.text();
  if (brut.length > 12000) return rep("refus", 413);
  // deno-lint-ignore no-explicit-any
  let q: any; try { q = JSON.parse(brut); } catch { return rep("refus", 400); }
  const ref = texte(q?.ref, 20), nom = texte(q?.nom, 80), mail = texte(q?.mail, 120), tel = texte(q?.tel, 30), type = texte(q?.type, 90), lieu = texte(q?.lieu, 120);
  const lignes: string[][] = (Array.isArray(q?.lignes) ? q.lignes : []).slice(0, 30).map((l: unknown[]) => [texte(l?.[0], 90), texte(l?.[1], 200)]);
  const details: string[] = (Array.isArray(q?.details) ? q.details : []).slice(0, 15).map((x: unknown) => texte(x, 300)).filter((x: string) => x && !/^Réponse à envoyer/.test(x));
  const chiffres = tel.replace(/\D/g, "");
  if (!/^DV-[0-9]{6}-[A-Z0-9]{4}$/.test(ref) || nom.length < 2 || !type) return rep("refus", 400);
  if (mail ? !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/i.test(mail) : chiffres.length < 8 || chiffres.length > 15) return rep("refus", 400);
  if ([nom, type, lieu, ...lignes.flat(), ...details].some((x) => LIEN.test(x))) return rep("refus", 400);

  const cle = env("SUPABASE_SERVICE_ROLE_KEY")!, r0 = await f(env("SUPABASE_URL") + "/rest/v1/rpc/reserver_envoi", {
    method: "POST", headers: { apikey: cle, Authorization: "Bearer " + cle, "Content-Type": "application/json" }, body: JSON.stringify({ p_ref: ref, p_mail: mail }),
  });
  if (!r0.ok) { console.error("base", r0.status); return rep("panne", 502); }
  const place = await r0.json();
  if (place !== "ok") return rep(place === "deja" ? "deja" : "limite");

  const lien = !q?.sansPdf && String(q?.lien ?? "").startsWith(PAGE) && /^[A-Za-z0-9_-]{20,9000}$/.test(String(q.lien).slice(PAGE.length)) ? String(q.lien) : "";
  const tr = lignes.map((l) => `<tr><td style="padding:8px;border-bottom:1px solid #e1e6e3">${esc(l[0])}</td><td align="right" style="padding:8px;border-bottom:1px solid #e1e6e3"><b>${esc(l[1])}</b></td></tr>`).join("");
  const recap = `<p style="font-size:17px"><b>${esc(type)}</b><br>Numéro : <b>${ref}</b></p><table width="100%" style="border-collapse:collapse;font-size:15px">${tr}</table>${details.length ? `<ul>${details.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${lieu ? `<p>Lieu : ${esc(lieu)}</p>` : ""}`;
  const pied = `<p>VRAICHAN SARL, Abidjan<br>WhatsApp 05 64 16 04 29 / 07 58 86 68 86<br>Fixe 27 22 49 82 31<br>contact@vraichan.com</p>`;
  const cadre = (h: string) => `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#182416"><img src="https://vraichan.com/logo-email.png" alt="VRAICHAN" height="60">${h}</div>`;
  const bouton = (u: string, t: string) => `<p><a href="${esc(u)}" style="background:#f09a3e;color:#182416;padding:13px 20px;border-radius:10px;text-decoration:none;font-weight:bold;display:inline-block">${t}</a></p>`;
  const wa = chiffres.length === 10 ? "225" + chiffres : chiffres;
  /* Commande de l'appli, prix ferme, sans article à confirmer : payable tout de suite, comme à l'écran (30/12/2026). */
  const tout = lignes.flat().concat(details).join(" "), payable = /^Commande mat/.test(type) && /total[^\d]*\d/i.test(tout) && !/confirmer/i.test(tout);
  const msg = mail ? {
    from: `VRAICHAN SARL <${ICI}>`, to: [mail], bcc: [ICI], reply_to: ICI, subject: `Votre demande VRAICHAN ${ref}`,
    html: cadre(`<p>Bonjour ${esc(nom)},</p><p>Merci. Nous avons bien reçu votre demande.</p>${recap}${lien ? bouton(lien, "Voir mon devis") : ""}${payable ? "<p><b>Vous pouvez payer dès maintenant</b>, avec les moyens affichés à la fin de votre commande. Dès que l'argent est reçu, nous fixons le jour avec vous.</p>" : "<p>Nous confirmons le prix, le stock et la livraison par écrit. <b>Ne payez rien avant cette confirmation.</b></p>"}<p>Pour changer quelque chose, répondez à ce mail.</p>${pied}`),
  } : {
    from: `VRAICHAN SARL <${ICI}>`, to: [ICI], subject: `Nouvelle demande ${ref} : répondre sur WhatsApp`,
    html: cadre(`<p>Ce client a donné seulement son WhatsApp : ${esc(nom)}, ${esc(tel)}.</p>${recap}${bouton(`https://wa.me/${wa}?text=${encodeURIComponent(`Bonjour ${nom}, ici VRAICHAN. Voici votre demande ${ref}.${lien ? `\n${lien}` : ""}\n${payable ? "Vous pouvez payer dès maintenant, avec les moyens affichés à la fin de votre commande." : "Nous confirmons le prix, le stock et la livraison avant tout paiement."}`)}`, "Répondre sur WhatsApp")}`),
  };
  const r = await f("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${env("RESEND_DEVIS")}`, "Content-Type": "application/json", "Idempotency-Key": `devis-${ref}` }, body: JSON.stringify(msg),
  });
  if (!r.ok) { console.error("Resend", r.status); return rep("panne", 502); }
  return rep(mail ? "envoye" : "prevenu");
}
// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno;
if (D?.serve) D.serve((req: Request) => traiter(req, (k) => D.env.get(k)));
