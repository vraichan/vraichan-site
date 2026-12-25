/* Page de paiement par virement d'une commande pro VRAICHAN (paiement.html?c=<id de commande>) */
(function () {
  var C = window.VRAICHAN_COMPTES || {};
  var $ = function (id) { return document.getElementById(id); };
  var F = function (n) { return Math.round(n || 0).toLocaleString("fr-FR").replace(/[  ]/g, " ") + " F CFA"; };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  function etat(t) { $("etat").innerHTML = t; }

  // Montant en lettres (français), pour l'ordre de virement
  var U = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize"];
  var D = ["", "dix", "vingt", "trente", "quarante", "cinquante", "soixante"];
  function moins100(n) {
    if (n <= 16) return U[n];
    if (n < 20) return "dix-" + U[n - 10];
    var d = Math.floor(n / 10), u = n % 10;
    if (d === 7 || d === 9) return (d === 7 ? "soixante" : "quatre-vingt") + (d === 7 && u === 1 ? "-et-" : "-") + moins100(10 + u);
    if (d === 8) return "quatre-vingt" + (u ? "-" + U[u] : "s");
    return D[d] + (u === 1 ? "-et-un" : u ? "-" + U[u] : "");
  }
  function moins1000(n) {
    var c = Math.floor(n / 100), r = n % 100, t = "";
    if (c) t = (c > 1 ? U[c] + "-cent" + (r ? "" : "s") : "cent");
    if (r) t += (t ? "-" : "") + moins100(r);
    return t;
  }
  function lettres(n) {
    n = Math.round(n);
    if (!n) return "zéro";
    var parts = [], mds = Math.floor(n / 1e9), mns = Math.floor(n / 1e6) % 1000, mls = Math.floor(n / 1000) % 1000, r = n % 1000;
    if (mds) parts.push(moins1000(mds) + "-milliard" + (mds > 1 ? "s" : ""));
    if (mns) parts.push(moins1000(mns) + "-million" + (mns > 1 ? "s" : ""));
    if (mls) parts.push(mls === 1 ? "mille" : moins1000(mls).replace(/(cent|vingt)s$/, "$1") + "-mille");
    if (r) parts.push(moins1000(r));
    var t = parts.join("-");
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  function ligne(label, valeur) {
    if (!valeur) return "";
    return "<span class='muted'>" + label + "</span><b>" + esc(valeur) + "</b><button class='btn l p copier' data-v='" + esc(valeur) + "'>Copier</button>";
  }

  if (!C.SUPABASE_URL || !window.supabase) { etat("Service indisponible. Contactez-nous sur WhatsApp au 07 58 86 68 86."); return; }
  var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
  var id = new URLSearchParams(location.search).get("c");

  (async function () {
    var s = await sb.auth.getSession();
    if (!s.data.session) { etat("Connectez-vous d'abord à votre <a href='compte.html'>compte pro</a>, puis rouvrez le lien de paiement depuis « Mes commandes »."); return; }
    if (!id) { etat("Commande introuvable. Ouvrez « Payer par virement » depuis « Mes commandes » dans votre <a href='compte.html'>compte pro</a>."); return; }

    var res = await Promise.all([
      sb.from("commandes_pro").select("*").eq("id", id).maybeSingle(),
      sb.from("client_moi").select("id,raison_sociale,rccm,ncc,type_client,contact_nom,telephone,whatsapp,email,commune,quartier,statut,plafond_credit,delai_jours").maybeSingle(),
      sb.from("infos_virement").select("*").maybeSingle()
    ]);
    var c = res[0].data, moi = res[1].data || {}, v = res[2].data;
    if (!c) { etat("Cette commande n'existe pas ou n'est pas rattachée à votre compte."); return; }
    if (!v || !(v.rib || v.iban)) { etat("Les coordonnées bancaires s'affichent une fois votre compte validé par VRAICHAN. Écrivez-nous sur <a href='https://wa.me/" + C.WHATSAPP + "'>WhatsApp</a>."); return; }

    var reste = Math.max(0, (c.total || 0) - (c.montant_paye || 0));
    if (c.statut === "annulee") { etat("La commande " + esc(c.ref) + " est annulée : aucun paiement à faire."); return; }
    if (reste <= 0) { etat("La commande " + esc(c.ref) + " est entièrement payée. Merci !"); return; }

    var client = moi.raison_sociale || "";
    $("etat").classList.add("cache"); $("bloc").classList.remove("cache");
    $("ref").textContent = c.ref; $("client").textContent = client;
    $("montant").textContent = F(reste);
    $("detail").textContent = "Total de la commande : " + F(c.total) + (c.montant_paye ? " · déjà payé : " + F(c.montant_paye) : "");
    $("libelle").textContent = c.ref;
    document.querySelectorAll(".r-ref").forEach(function (e) { e.textContent = c.ref; });

    $("banque").innerHTML = ligne("Bénéficiaire", v.titulaire || "VRAICHAN SARL") +
      ligne("Banque", (v.banque || "") + (v.agence ? " – " + v.agence : "")) +
      ligne("RIB", v.rib) + ligne("IBAN", v.iban) + ligne("BIC / SWIFT", v.bic) +
      ligne("Montant", String(Math.round(reste))) + ligne("Libellé", c.ref);
    document.querySelectorAll(".copier").forEach(function (b) {
      b.onclick = function () {
        var t = b.dataset.v;
        (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () {
          b.textContent = "Copié ✓"; setTimeout(function () { b.textContent = "Copier"; }, 1500);
        }).catch(function () { prompt("Copiez :", t); });
      };
    });

    // Ordre de virement imprimable
    $("o-client").textContent = client;
    $("o-titulaire").textContent = v.titulaire || "VRAICHAN SARL";
    $("o-banque").textContent = (v.banque || "") + (v.agence ? " – " + v.agence : "");
    $("o-rib").textContent = v.rib || "–"; $("o-iban").textContent = v.iban || "–"; $("o-bic").textContent = v.bic || "–";
    $("o-montant").textContent = F(reste);
    $("o-lettres").textContent = lettres(reste) + " francs CFA";
    $("o-motif").textContent = "Paiement commande " + c.ref + " – " + client;
    $("o-date").textContent = new Date().toLocaleDateString("fr-FR");
    $("b-imprimer").onclick = function () { document.title = "Ordre de virement " + c.ref + " - VRAICHAN"; window.print(); };

    $("b-preuve").href = "https://wa.me/" + C.WHATSAPP + "?text=" + encodeURIComponent(
      "Bonjour VRAICHAN, j'ai effectué le virement de " + F(reste) + " pour la commande " + c.ref + " (" + client + "). Je joins l'avis de virement.");
  })().catch(function () { etat("Erreur de chargement. Réessayez ou contactez-nous sur WhatsApp au 07 58 86 68 86."); });
})();
