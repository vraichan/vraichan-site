/* Reçu de paiement d'une commande VRAICHAN (recu.html?c=<id de commande>) : client propriétaire ou équipe */
(function () {
  var C = window.VRAICHAN_COMPTES || {};
  var $ = function (id) { return document.getElementById(id); };
  var F = function (n) { return Math.round(n || 0).toLocaleString("fr-FR").replace(/[  ]/g, " ") + " F CFA"; };
  var D = function (s) { return s ? new Date(s).toLocaleDateString("fr-FR") : "–"; };
  var MOY = { wave: "Wave / Orange Money", virement: "Virement bancaire", cheque: "Chèque", especes: "Espèces" };
  function etat(t) { $("etat").innerHTML = t; }
  if (!C.SUPABASE_URL || !window.supabase) { etat("Service indisponible."); return; }
  var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
  var id = new URLSearchParams(location.search).get("c");
  (async function () {
    var s = await sb.auth.getSession();
    if (!s.data.session) { etat("Connectez-vous d'abord à votre <a href='compte.html'>compte pro</a>, puis rouvrez ce lien."); return; }
    if (!id) { etat("Reçu introuvable."); return; }
    var r = await Promise.all([
      sb.from("commandes_pro").select("*").eq("id", id).maybeSingle(),
      sb.from("paiements_pro").select("*").eq("commande_id", id).order("cree_le"),
      sb.from("commandes").select("clients(raison_sociale, nom_contact)").eq("id", id).maybeSingle(),
      sb.from("client_moi").select("raison_sociale").maybeSingle()
    ]);
    var c = r[0].data, ps = r[1].data || [];
    if (!c) { etat("Cette commande n'existe pas ou n'est pas rattachée à votre compte."); return; }
    if (!ps.length) { etat("Aucun paiement n'est encore enregistré pour la commande " + c.ref + "."); return; }
    var cl = (r[2].data && r[2].data.clients) || {};
    var client = cl.raison_sociale || cl.nom_contact || (r[3].data && r[3].data.raison_sociale) || "Client VRAICHAN";
    var paye = ps.reduce(function (t, p) { return t + Number(p.montant || 0); }, 0), reste = Math.max(0, Number(c.total || 0) - paye);
    $("num").textContent = "REC-" + c.ref; $("date").textContent = D(new Date());
    $("client").textContent = client; $("ref").textContent = c.ref; $("dcmd").textContent = D(c.cree_le);
    $("lignes").innerHTML = ps.map(function (p) {
      var e = function (x) { return String(x == null ? "" : x).replace(/[&<>"']/g, function (k) { return "&#" + k.charCodeAt(0) + ";"; }); };
      return "<tr><td>" + D(p.confirme_le || p.cree_le) + "</td><td>" + e(MOY[p.moyen] || p.moyen) + "</td><td>" + e(p.fournisseur_ref || "–") + "</td><td>" + F(p.montant) + "</td></tr>";
    }).join("");
    $("paye").textContent = F(paye); $("total").textContent = F(c.total); $("reste").textContent = reste > 0 ? F(reste) : "0 F CFA";
    $("tampon").textContent = reste > 0 ? "ACOMPTE REÇU" : "PAYÉ – SOLDÉ";
    document.title = "Reçu REC-" + c.ref + " - VRAICHAN";
    $("etat").classList.add("cache"); $("bloc").classList.remove("cache");
  })().catch(function () { etat("Erreur de chargement. Réessayez ou contactez-nous sur WhatsApp au 07 58 86 68 86."); });
})();
