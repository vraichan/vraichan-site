// Notification du navigateur (Web Push) sans contenu : la page du client va lire elle-même l'état de sa livraison.
// Signature VAPID avec les outils standards du serveur, aucun compte ni abonnement chez un tiers.
const b64 = (o) => btoa(String.fromCharCode(...new Uint8Array(o))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const texte = (o) => b64(new TextEncoder().encode(JSON.stringify(o)));
const HOTES = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//;

export const adresseOk = (u) => HOTES.test(u);

export async function entetes(adresse, clePriveeJwk, clePublique, contact) {
  const cle = await crypto.subtle.importKey("jwk", clePriveeJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const corps = texte({ typ: "JWT", alg: "ES256" }) + "." + texte({ aud: new URL(adresse).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contact });
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, cle, new TextEncoder().encode(corps));
  return { Authorization: `vapid t=${corps}.${b64(sig)}, k=${clePublique}`, TTL: "7200", Urgency: "high", "Content-Length": "0" };
}

// Renvoie le nombre de téléphones prévenus.
export async function prevenir(adresses, cle, clePublique, contact, envoi = fetch) {
  const r = await Promise.allSettled(adresses.filter(adresseOk).map(async (a) => {
    const rep = await envoi(a, { method: "POST", headers: await entetes(a, cle, clePublique, contact) });
    if (!rep.ok) throw new Error("refus " + rep.status);
  }));
  return r.filter((x) => x.status === "fulfilled").length;
}
