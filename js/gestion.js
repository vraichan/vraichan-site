/* Gestion VRAICHAN – validation des comptes, plafonds de crédit, commandes, paiements reçus */
(function () {
  var C = window.VRAICHAN_COMPTES || {};
  var $ = function (id) { return document.getElementById(id); };
  var F = function (n) { return Math.round(n || 0).toLocaleString("fr-FR").replace(/[  ]/g, " ") + " F"; };
  var D = function (s) { return s ? new Date(s).toLocaleDateString("fr-FR") : "–"; };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var LIB = { en_attente: "En attente", valide: "Validé", suspendu: "Suspendu", nouvelle: "Reçue",
    confirmee: "Confirmée", livree: "Livrée", annulee: "Annulée", credit: "Crédit", comptant: "Comptant", wave: "Wave", virement: "Virement", cheque: "Chèque", especes: "Espèces" };
  function msg(id, t, ok) { var m = $(id); m.textContent = t || ""; m.className = "msg " + (ok ? "ok" : "err"); }
  function voir(v) { ["v-connexion", "v-gestion", "v-config", "v-nouveau"].forEach(function (x) { $(x).classList.toggle("cache", x !== v); }); }

  if (!C.SUPABASE_URL || !C.SUPABASE_ANON_KEY || !window.supabase) { voir("v-config"); return; }
  var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
  var clients = [], commandes = [], paiementsTous = [], extra = {}, preuves = {}, filtre = "ouvertes";
  var auj = new Date().toISOString().slice(0, 10);

  $("f-connexion").onsubmit = async function (e) {
    e.preventDefault();
    var r = await sb.auth.signInWithPassword({ email: $("c-mail").value.trim(), password: $("c-mdp").value });
    if (r.error) { msg("m-connexion", "E-mail ou mot de passe incorrect."); return; }
    charger();
  };
  $("f-virement").onsubmit = async function (e) {
    e.preventDefault();
    var d = { maj_le: new Date().toISOString() };
    ["titulaire", "banque", "agence", "rib", "iban", "bic"].forEach(function (k) { d[k] = $("v-" + k).value.trim(); });
    var r = await sb.from("infos_virement").update(d).eq("id", 1).select();
    if (r.error || !r.data || !r.data.length) msg("m-virement", "Non enregistré : seul le gérant peut modifier ces coordonnées.");
    else msg("m-virement", "Coordonnées enregistrées : vos clients validés les voient dans leur espace.", true);
  };
  var recup = /type=recovery/.test(location.hash);
  sb.auth.onAuthStateChange(function (ev) { if (ev === "PASSWORD_RECOVERY") { recup = true; voir("v-nouveau"); } });
  $("lien-oubli").onclick = async function (e) {
    e.preventDefault();
    var m = $("c-mail").value.trim();
    if (!m) { msg("m-connexion", "Indiquez d'abord votre e-mail ci-dessus."); return; }
    var r = await sb.auth.resetPasswordForEmail(m, { redirectTo: location.origin + location.pathname });
    msg("m-connexion", r.error ? "Envoi impossible : " + r.error.message : "Lien envoyé à " + m + ". Ouvrez l'e-mail et cliquez sur le lien.", !r.error);
  };
  $("f-nouveau").onsubmit = async function (e) {
    e.preventDefault();
    var r = await sb.auth.updateUser({ password: $("n-mdp").value });
    if (r.error) { msg("m-nouveau", r.error.message); return; }
    recup = false; history.replaceState(null, "", location.pathname);
    msg("m-nouveau", "Mot de passe enregistré.", true); setTimeout(charger, 800);
  };
  $("lien-deco").onclick = async function (e) { e.preventDefault(); await sb.auth.signOut(); location.reload(); };
  document.querySelectorAll("#filtre button").forEach(function (b) {
    b.onclick = function () {
      filtre = b.dataset.f;
      document.querySelectorAll("#filtre button").forEach(function (x) { x.classList.toggle("actif", x === b); });
      tableCommandes();
    };
  });

  async function charger() {
    if (recup) { voir("v-nouveau"); return; }
    var s = await sb.auth.getSession();
    if (!s.data.session) { voir("v-connexion"); return; }
    $("lien-deco").classList.remove("cache");
    var a = await sb.rpc("est_equipe");
    if (!a.data) { voir("v-connexion"); msg("m-connexion", "Ce compte n'a pas l'accès gestion VRAICHAN."); return; }
    voir("v-gestion");
    var r1 = await sb.rpc("liste_clients_pro");
    clients = r1.data || [];
    var r2 = await sb.from("commandes_pro").select("*").order("cree_le", { ascending: false }).limit(500);
    commandes = r2.data || [];
    var rp = await sb.from("paiements_pro").select("commande_id,cree_le,confirme_le,statut").limit(2000);
    paiementsTous = rp.data || [];
    // Devis venus du site et de l'appli : client et produits sont dans la fiche commande (detail), pas dans lignes_commande.
    extra = {};
    var ids = commandes.map(function (c) { return c.id; });
    for (var i = 0; i < ids.length; i += 100) {
      var rx = await sb.from("commandes").select("id, detail, devis_pdf_url, clients(raison_sociale, nom_contact, telephone, whatsapp, user_id)").in("id", ids.slice(i, i + 100));
      (rx.data || []).forEach(function (x) { extra[x.id] = x; });
    }
    await lirePreuves();
    var r3 = await sb.from("produits_pro").select("*").order("ordre");
    var iv = await sb.from("infos_virement").select("*").maybeSingle();
    if (iv.data) ["titulaire", "banque", "agence", "rib", "iban", "bic"].forEach(function (k) { $("v-" + k).value = iv.data[k] || ""; });
    tableClients(); tableCommandes(); tableVirements(); tableProduits(r3.data || []); chiffres(); tableCredit(); tableEquipe();
    aFaire(r3.data || [], iv.data);
  }

  // Preuves de paiement déposées par les clients (dépôt privé « preuves », un dossier par client, <référence>_<date>).
  async function lirePreuves() {
    preuves = {};
    var ids = {}; Object.keys(extra).forEach(function (k) { var u = (extra[k].clients || {}).user_id; if (u) ids[u] = 1; });
    await Promise.all(Object.keys(ids).map(async function (u) {
      var r = await sb.storage.from("preuves").list(u, { limit: 200, sortBy: { column: "created_at", order: "asc" } });
      (r.data || []).forEach(function (f) { preuves[f.name.split("_")[0]] = u + "/" + f.name; });
    }));
  }

  // Crédit par client : calculé par la base (fonction suivi_credit, réservée à l'équipe), retards en premier.
  async function tableCredit() {
    var t = $("t-credit");
    var r = await sb.rpc("suivi_credit");
    if (r.error) { t.innerHTML = "<tr><td colspan='7' class='muted'>Crédit indisponible : " + esc(r.error.message) + "</td></tr>"; return; }
    var d = r.data || [];
    if (!d.length) { t.innerHTML = "<tr><td colspan='7' class='muted'>Aucun client à crédit pour l'instant.</td></tr>"; return; }
    t.innerHTML = d.map(function (c) {
      var ret = c.jours_retard > 0;
      return "<tr><td><b>" + esc(c.raison_sociale) + "</b>" + (c.telephone ? "<br><span class='muted'>" + esc(c.telephone) + "</span>" : "") + "</td>" +
        "<td>" + esc(c.statut || "") + "</td><td>" + F(c.plafond) + "</td><td>" + F(c.encours) + "</td><td>" + F(c.disponible) + "</td>" +
        "<td" + (ret ? " style='color:#b3261e;font-weight:bold'>" + c.jours_retard + " j" : ">–") + "</td><td>" + (c.delai_jours == null ? "–" : c.delai_jours) + "</td></tr>";
    }).join("");
  }

  function reste(c) { return c.total - c.montant_paye; }
  function enRetard(c) { return c.mode === "credit" && c.statut !== "annulee" && reste(c) > 0 && c.echeance && c.echeance < auj; }
  function nomClient(id, cmd) {
    var c = clients.find(function (x) { return x.id === id; }); if (c) return c.raison_sociale;
    var x = cmd && extra[cmd.id] && extra[cmd.id].clients; if (!x) return "?";
    return (x.raison_sociale || x.nom_contact || "Client") + ((x.whatsapp || x.telephone) ? " · " + (x.whatsapp || x.telephone) : "");
  }
  function produits(c) {
    if (c.lignes && c.lignes.length) return c.lignes.map(function (l) { return esc(l.libelle) + " × " + l.qte + " " + esc(l.unite); }).join("<br>");
    var d = (extra[c.id] && extra[c.id].detail) || {}, t = [];
    if (d.type) t.push("<b>" + esc(d.type) + "</b>");
    (d.lignes || []).forEach(function (l) { t.push(Array.isArray(l) ? esc(l[0]) + " : " + esc(l[1]) : esc(typeof l === "object" ? JSON.stringify(l) : l)); });
    (d.details || []).forEach(function (x) { t.push(esc(typeof x === "object" ? JSON.stringify(x) : x)); });
    return t.join("<br>") || "<span class='muted'>Sur devis</span>";
  }

  function chiffres() {
    var ouverts = commandes.filter(function (c) { return c.mode === "credit" && c.statut !== "annulee" && reste(c) > 0; });
    $("k-attente").textContent = clients.filter(function (c) { return c.statut === "en_attente"; }).length;
    $("k-plafonds").textContent = F(clients.filter(function (c) { return c.statut === "valide"; }).reduce(function (s, c) { return s + Number(c.plafond_credit); }, 0));
    $("k-encours").textContent = F(ouverts.reduce(function (s, c) { return s + reste(c); }, 0));
    $("k-retard").textContent = F(ouverts.filter(enRetard).reduce(function (s, c) { return s + reste(c); }, 0));
  }

  function comptantPayees(id) {
    return commandes.filter(function (c) { return c.client_id === id && c.mode === "comptant" && c.statut !== "annulee" && reste(c) <= 0; }).length;
  }
  // Niveau de crédit atteint (js/niveaux-credit.js). Le bouton remplit seulement le plafond : rien ne s'enregistre sans « Enregistrer ».
  function niveauClient(c) {
    var N = window.VRAICHAN_NIVEAUX; if (!N) return "";
    var ids = {}, cs = commandes.filter(function (x) { if (x.client_id === c.id) { ids[x.id] = 1; return true; } return false; });
    var r = N.calculer(cs, paiementsTous.filter(function (p) { return ids[p.commande_id]; }));
    var t = "<br>Payées à temps : " + r.aTemps + " · ";
    if (!r.niveau) return t + "aucun niveau (encore " + r.manque + " payée" + (r.manque > 1 ? "s" : "") + " comptant)";
    t += "<b>niveau " + r.niveau.n + " atteint</b>, jusqu'à " + F(r.niveau.plafond);
    if (r.suivant) t += " (niveau " + r.suivant.n + " dans " + r.manque + " commande" + (r.manque > 1 ? "s" : "") + ")";
    if (Number(c.plafond_credit) < r.niveau.plafond)
      t += "<br><button type='button' class='btn o p c-niv' data-niveau='" + r.niveau.n + "' data-plafond='" + r.niveau.plafond + "'" + (r.niveau.cheque ? " data-cheque='1'" : "") + ">Valider le niveau " + r.niveau.n + "</button>";
    return t;
  }
  function tableClients() {
    $("t-clients").innerHTML = clients.length ? clients.map(function (c) {
      return "<tr data-id='" + c.id + "'><td><b>" + esc(c.raison_sociale) + "</b><br><span class='muted'>" + esc(c.type_client) +
        " · RCCM " + esc(c.rccm || "–") + " · NCC " + esc(c.ncc || "–") + "<br>" + esc(c.commune || "") + " " + esc(c.quartier || "") +
        (c.besoin_mensuel ? "<br>Besoin : " + esc(c.besoin_mensuel) : "") + "<br><b>Commandes payées comptant : " + comptantPayees(c.id) + " / 2</b>" + niveauClient(c) + "</span></td><td>" + esc(c.contact_nom) + "<br>" +
        "<a href='tel:" + esc(c.telephone) + "'>" + esc(c.telephone) + "</a><br><span class='muted'>" + esc(c.email || "") + "</span></td>" +
        "<td><select class='c-s'>" + ["en_attente", "valide", "suspendu"].map(function (s) {
          return "<option value='" + s + "'" + (s === c.statut ? " selected" : "") + ">" + LIB[s] + "</option>"; }).join("") + "</select></td>" +
        "<td><input class='c-p' type='number' min='0' step='50000' value='" + c.plafond_credit + "'><br><input class='c-g' placeholder='Chèque de garantie (n°, banque) si > 2 M' value='" + esc(c.cheque_garantie || "") + "'></td>" +
        "<td><input class='c-d' type='number' min='0' max='90' value='" + c.delai_jours + "' style='width:70px'></td>" +
        "<td><textarea class='c-n' rows='2'>" + esc(c.note_interne || "") + "</textarea></td>" +
        "<td><button class='btn v p c-ok'>Enregistrer</button></td></tr>";
    }).join("") : "<tr><td colspan='7' class='muted'>Aucune demande pour l'instant.</td></tr>";
    document.querySelectorAll("#t-clients .c-niv").forEach(function (b) {
      b.onclick = function () {
        var tr = b.closest("tr"); tr.querySelector(".c-p").value = b.dataset.plafond;
        if (tr.querySelector(".c-s").value !== "valide") tr.querySelector(".c-s").value = "valide";
        msg("m-gestion", "Plafond du niveau " + b.dataset.niveau + " mis dans la ligne : vérifiez le dossier" + (b.dataset.cheque ? " et notez le chèque de garantie" : "") + ", puis appuyez sur Enregistrer.", true);
        tr.querySelector(".c-p").focus();
      };
    });
    document.querySelectorAll("#t-clients .c-ok").forEach(function (b) {
      b.onclick = async function () {
        var tr = b.closest("tr");
        var r = await sb.rpc("valider_client", { p_client: tr.dataset.id, p_statut: tr.querySelector(".c-s").value,
          p_plafond: Number(tr.querySelector(".c-p").value || 0), p_delai: Number(tr.querySelector(".c-d").value || 0),
          p_note: tr.querySelector(".c-n").value, p_cheque: tr.querySelector(".c-g").value });
        msg("m-gestion", r.error ? r.error.message : "Client enregistré.", !r.error);
        if (!r.error) charger();
      };
    });
  }

  // Fenêtre intégrée à la page (remplace les fenêtres grises du navigateur, pratiques sur téléphone).
  function fenetre(titre, texte, champs, okLib) {
    return new Promise(function (fin) {
      var f = document.createElement("div"); f.className = "fen";
      f.innerHTML = "<form class='fen-boite'><h3>" + esc(titre) + "</h3>" + (texte ? "<p class='muted'>" + texte + "</p>" : "") +
        (champs || []).map(function (c) {
          var e = c.options ? "<select name='" + c.id + "'>" + c.options.map(function (o) { return "<option value='" + o[0] + "'" + (o[0] === c.value ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select>"
            : "<input name='" + c.id + "' inputmode='" + (c.num ? "numeric" : "text") + "' value='" + esc(c.value == null ? "" : String(c.value)) + "'" + (c.req ? " required" : "") + ">";
          return "<label>" + esc(c.label) + e + "</label>";
        }).join("") + "<div class='fen-btns'><button type='button' class='btn l' data-x='1'>Retour</button><button class='btn v' type='submit'>" + esc(okLib || "Valider") + "</button></div></form>";
      document.body.appendChild(f);
      var fo = f.querySelector("form"), i = fo.querySelector("input,select"); if (i) { i.focus(); if (i.select) i.select(); }
      var ferme = function (v) { f.remove(); fin(v); };
      f.querySelector("[data-x]").onclick = function () { ferme(null); };
      f.onclick = function (e) { if (e.target === f) ferme(null); };
      fo.onsubmit = function (e) { e.preventDefault(); var v = {}; (champs || []).forEach(function (c) { v[c.id] = fo.elements[c.id].value.trim(); }); ferme(v); };
    });
  }
  function nombre(v) { return Math.round(Number(String(v || "").replace(/[\s  .]/g, "").replace(",", "."))); }
  // Total estimé envoyé par le site ou l'appli (« Total estimé : 1 660 000 F »), pour pré-remplir le chiffrage.
  function estime(c) {
    var d = (extra[c.id] && extra[c.id].detail) || {}, tout = JSON.stringify(d);
    var m = tout.match(/Total estim[ée]+\s*:\s*([\d\s  .]+)/i);
    if (m) return nombre(m[1]);
    var t = 0; (c.lignes || []).forEach(function (l) { t += (Number(l.prix) || 0) * (Number(l.qte) || 0); }); return t || "";
  }

  function tableCommandes() {
    var liste = commandes.filter(function (c) {
      if (filtre === "retard") return enRetard(c);
      if (filtre === "ouvertes") return c.statut !== "annulee" && (c.statut !== "livree" || reste(c) > 0);
      return true;
    });
    $("t-commandes").innerHTML = liste.length ? liste.map(function (c) {
      var r = reste(c), act = "";
      var aChiffrer = !(Number(c.total) > 0) && c.statut !== "annulee";
      if (aChiffrer) act += "<button class='btn v p' data-chif='" + estime(c) + "'>Chiffrer</button> ";
      else if (c.statut === "nouvelle") act += "<button class='btn v p' data-s='confirmee'>Confirmer</button> ";
      if (c.statut === "nouvelle" || c.statut === "confirmee") act += "<button class='btn l p' data-s='livree'>Livrée</button> <button class='btn l p' data-s='annulee'>Annuler</button> ";
      if (!aChiffrer && r > 0 && c.statut !== "annulee") act += "<button class='btn o p' data-pay='1'>Paiement reçu</button>";
      var ex = extra[c.id] || {}, cl = ex.clients || {}, tel = String(cl.whatsapp || cl.telephone || "").replace(/\D/g, "");
      if (tel.length === 10) tel = "225" + tel;
      if (ex.devis_pdf_url && /^https:\/\//.test(ex.devis_pdf_url)) act += " <a class='btn l p' target='_blank' rel='noopener' href='" + esc(ex.devis_pdf_url) + "'>Devis</a>";
      if (preuves[c.ref.replace(/[^A-Za-z0-9-]/g, "")]) act += " <button class='btn o p' data-preuve='" + esc(c.ref) + "'>Voir la preuve</button>";
      if (Number(c.montant_paye) > 0) act += " <a class='btn l p' target='_blank' href='recu.html?c=" + encodeURIComponent(c.id) + "'>Reçu</a>";
      if (tel) act += " <a class='btn v p' target='_blank' rel='noopener' href='https://wa.me/" + tel + "?text=" + encodeURIComponent("Bonjour, VRAICHAN SARL au sujet de votre demande " + c.ref + ".\n\ncontact@vraichan.com") + "'>WhatsApp</a>";
      return "<tr data-id='" + c.id + "' data-ref='" + esc(c.ref) + "' data-reste='" + r + "' data-reg='" + esc(c.reglement || "wave") + "'><td><b>" + esc(c.ref) + "</b><br><span class='muted'>" + LIB[c.mode] + " · " + (LIB[c.reglement] || "") + " · " + D(c.cree_le) +
        "</span></td><td>" + esc(nomClient(c.client_id, c)) + "<br><span class='muted'>" + esc(c.lieu_livraison || "") + "</span></td><td>" +
        produits(c) + "</td><td>" + (Number(c.total) > 0 ? F(c.total) : "<span class='muted'>À chiffrer</span>") +
        "</td><td>" + (aChiffrer ? "–" : r > 0 ? F(r) : "Payé") + "</td><td>" + D(c.echeance) + "</td><td><span class='badge " + (enRetard(c) ? "retard'>En retard" : c.statut + "'>" + LIB[c.statut]) +
        "</span></td><td>" + act + "</td></tr>";
    }).join("") : "<tr><td colspan='8' class='muted'>Rien à afficher.</td></tr>";
    document.querySelectorAll("#t-commandes [data-s]").forEach(function (b) {
      b.onclick = async function () {
        if (b.dataset.s === "annulee" && !(await fenetre("Annuler " + b.closest("tr").dataset.ref + " ?", "La commande restera visible dans « Toutes », avec le statut Annulée.", [], "Oui, annuler"))) return;
        var r = await sb.rpc("changer_statut_commande", { p_commande: b.closest("tr").dataset.id, p_statut: b.dataset.s });
        msg("m-gestion", r.error ? r.error.message : "Commande mise à jour.", !r.error); if (!r.error) charger();
      };
    });
    document.querySelectorAll("#t-commandes [data-preuve]").forEach(function (b) {
      b.onclick = async function () {
        var w = window.open("", "_blank");
        var r = await sb.storage.from("preuves").createSignedUrl(preuves[b.dataset.preuve.replace(/[^A-Za-z0-9-]/g, "")], 300);
        if (r.error) { if (w) w.close(); msg("m-gestion", "Preuve illisible : " + r.error.message); return; }
        if (w) { w.opener = null; w.location = r.data.signedUrl; } else location.href = r.data.signedUrl;
      };
    });
    document.querySelectorAll("#t-commandes [data-pay]").forEach(function (b) {
      b.onclick = async function () {
        var tr = b.closest("tr");
        var v = await fenetre("Paiement reçu – " + tr.dataset.ref, "Reste à payer : <b>" + F(Number(tr.dataset.reste)) + "</b>", [
          { id: "m", label: "Montant reçu (F CFA)", value: tr.dataset.reste, num: true, req: true },
          { id: "moyen", label: "Moyen", value: tr.dataset.reg || "wave", options: [["wave", "Wave ou Orange Money"], ["virement", "Virement"], ["cheque", "Chèque"], ["especes", "Espèces"]] },
          { id: "ref", label: "Référence (n° de chèque, ID de transaction…)", value: "" }], "Enregistrer le paiement");
        if (!v) return;
        var r = await sb.rpc("enregistrer_paiement", { p_commande: tr.dataset.id, p_montant: nombre(v.m), p_moyen: v.moyen, p_ref: v.ref });
        if (r.error) { msg("m-gestion", r.error.message); return; }
        await confirmerPaiement(tr.dataset.id, tr.dataset.ref, nombre(v.m));
        charger();
      };
    });
    document.querySelectorAll("#t-commandes [data-chif]").forEach(function (b) {
      b.onclick = async function () {
        var tr = b.closest("tr");
        var v = await fenetre("Chiffrer " + tr.dataset.ref, "Montant total TTC à facturer au client, transport compris. Le montant estimé par le site est pré-rempli : corrige-le si besoin. La demande passe ensuite en « Confirmée ».",
          [{ id: "t", label: "Total TTC (F CFA)", value: b.dataset.chif, num: true, req: true }], "Enregistrer le montant");
        if (!v) return;
        var n = nombre(v.t); if (!(n > 0)) { msg("m-gestion", "Montant invalide."); return; }
        var r = await sb.rpc("chiffrer_commande", { p_commande: tr.dataset.id, p_total: n });
        msg("m-gestion", r.error ? r.error.message : tr.dataset.ref + " chiffrée à " + F(n) + ". Tu peux maintenant encaisser ou envoyer le lien de paiement.", !r.error); if (!r.error) charger();
      };
    });
  }

  // Confirmation au client après un paiement : e-mail automatique avec le devis (fonction recu-paiement),
  // puis message WhatsApp de confirmation prêt à envoyer au numéro du client.
  async function confirmerPaiement(id, ref, montant) {
    var r = await sb.functions.invoke("recu-paiement", { body: { commande_id: id, montant: montant } });
    var d = r.data || {};
    var etat = { envoye: "e-mail de confirmation envoyé au client avec son devis", absent: "pas d'e-mail pour ce client",
      non_configure: "e-mail non envoyé : clé Resend à ajouter dans Supabase", echec: "l'e-mail n'a pas pu partir" }[d.email] || "e-mail non envoyé";
    msg("m-gestion", "Paiement enregistré pour " + ref + " – " + (r.error ? "confirmation automatique indisponible" : etat) + ".", true);
    if (d.whatsapp && await fenetre("Confirmer sur WhatsApp ?", "Le client reçoit sur WhatsApp (+" + esc(d.whatsapp.numero) + ") la confirmation de son paiement, le lien du devis et de son reçu. Si ce numéro n'a pas WhatsApp, WhatsApp te le signalera.", [], "Envoyer sur WhatsApp"))
      window.open(d.whatsapp.lien, "_blank");
  }

  // Virements attendus : commandes réglées par virement avec un reste à payer
  function telClient(c) {
    var ex = extra[c.id] || {}, cl = ex.clients || {}, t = String(cl.whatsapp || cl.telephone || "").replace(/\D/g, "");
    if (!t) { var k = clients.find(function (x) { return x.id === c.client_id; }) || {}; t = String(k.whatsapp || k.telephone || k.tel || "").replace(/\D/g, ""); }
    if (t.length === 10) t = "225" + t;
    return t;
  }
  function virementsAttendus() {
    return commandes.filter(function (c) { return c.reglement === "virement" && c.statut !== "annulee" && Number(c.total) > 0 && reste(c) > 0; });
  }
  function tableVirements() {
    var liste = virementsAttendus();
    $("t-virements").innerHTML = liste.length ? liste.map(function (c) {
      var tel = telClient(c), lien = "https://vraichan.com/paiement.html?c=" + encodeURIComponent(c.id), act = "<button class='btn o p' data-vir='1'>Virement reçu</button>";
      if (tel) act += " <a class='btn v p' target='_blank' rel='noopener' href='https://wa.me/" + tel + "?text=" + encodeURIComponent(
        "Bonjour, VRAICHAN SARL. Pour régler la commande " + c.ref + " (" + F(reste(c)) + ") par virement, retrouvez nos coordonnées bancaires et l'ordre de virement à imprimer ici (connexion à votre compte pro) :\n" + lien +
        "\nMerci d'indiquer " + c.ref + " dans le libellé.\n\ncontact@vraichan.com") + "'>Envoyer le lien de paiement</a>";
      return "<tr data-id='" + c.id + "' data-reste='" + reste(c) + "' data-ref='" + esc(c.ref) + "' data-tel='" + tel + "'><td><b>" + esc(c.ref) + "</b></td><td>" + esc(nomClient(c.client_id, c)) +
        "</td><td>" + F(reste(c)) + "</td><td>" + D(c.cree_le) + "</td><td>" + act + "</td></tr>";
    }).join("") : "<tr><td colspan='5' class='muted'>Aucun virement attendu.</td></tr>";
    document.querySelectorAll("#t-virements [data-vir]").forEach(function (b) {
      b.onclick = async function () {
        var tr = b.closest("tr");
        var v = await fenetre("Virement reçu – " + tr.dataset.ref, "Montant attendu : <b>" + F(Number(tr.dataset.reste)) + "</b>. Vérifie-le sur ton relevé AFG.", [
          { id: "m", label: "Montant reçu sur le compte AFG (F CFA)", value: tr.dataset.reste, num: true, req: true },
          { id: "ref", label: "Référence du virement sur le relevé (facultatif)", value: "" }], "Enregistrer le virement");
        if (!v) return;
        var r = await sb.rpc("enregistrer_paiement", { p_commande: tr.dataset.id, p_montant: nombre(v.m), p_moyen: "virement", p_ref: v.ref });
        if (r.error) { msg("m-gestion", r.error.message); return; }
        await confirmerPaiement(tr.dataset.id, tr.dataset.ref, nombre(v.m));
        charger();
      };
    });
  }

  // Bloc « À faire » : ce qui attend une action du gérant, avec un lien vers la bonne rubrique.
  function aFaire(ps, iv) {
    var t = [];
    var nb = function (n, un, plusieurs) { return n + " " + (n > 1 ? plusieurs : un); };
    var att = clients.filter(function (c) { return c.statut === "en_attente"; }).length;
    if (att) t.push(["r", "s-clients", nb(att, "compte pro à vérifier et valider", "comptes pros à vérifier et valider")]);
    var nouv = commandes.filter(function (c) { return c.statut === "nouvelle"; }).length;
    if (nouv) t.push(["r", "s-commandes", nb(nouv, "demande ou devis à confirmer", "demandes ou devis à confirmer")]);
    var ret = commandes.filter(enRetard).length;
    if (ret) t.push(["r", "s-commandes", nb(ret, "paiement en retard à relancer", "paiements en retard à relancer")]);
    var vir = virementsAttendus().length;
    if (vir) t.push(["o", "s-virements", nb(vir, "virement attendu : vérifie le relevé AFG", "virements attendus : vérifie le relevé AFG")]);
    var liv = commandes.filter(function (c) { return c.statut === "confirmee"; }).length;
    if (liv) t.push(["o", "s-commandes", nb(liv, "commande confirmée à livrer", "commandes confirmées à livrer")]);
    if (!iv || !(iv.rib || iv.iban)) t.push(["o", "s-banque", "Coordonnées bancaires à remplir : les clients ne peuvent pas encore payer par virement"]);
    var sansPrix = ps.filter(function (p) { return p.actif && p.prix == null && p.categorie !== "Voyage"; }).length;
    if (sansPrix) t.push(["g", "s-produits", nb(sansPrix, "produit actif encore « sur devis » (sans prix)", "produits actifs encore « sur devis » (sans prix)")]);
    $("afaire").innerHTML = t.length ? t.map(function (x) {
      return "<li class='af-" + x[0] + "'><a href='#" + x[1] + "'>" + esc(x[2]) + "</a></li>";
    }).join("") : "<li class='af-ok'>Tout est à jour. Aucune action en attente.</li>";
  }

  function tableProduits(ps) {
    $("t-produits").innerHTML = ps.map(function (p) {
      return "<tr data-code='" + esc(p.code) + "'><td>" + esc(p.libelle) + "<br><span class='muted'>" + esc([p.categorie, p.famille, p.marque].filter(Boolean).join(" · ")) + "</span></td>" +
        "<td><input class='p-p' type='number' min='0' step='500' value='" + (p.prix == null ? "" : p.prix) + "' placeholder='sur devis'></td><td>" + p.qte_min + " " + esc(p.unite) + "</td>" +
        "<td><input class='p-a' type='checkbox'" + (p.actif ? " checked" : "") + " style='width:auto'></td>" +
        "<td><input class='p-c' type='checkbox'" + (p.commande_pro ? " checked" : "") + " style='width:auto'></td>" +
        "<td><button class='btn v p'>Enregistrer</button></td></tr>";
    }).join("");
    document.querySelectorAll("#t-produits button").forEach(function (b) {
      b.onclick = async function () {
        var tr = b.closest("tr"), v = tr.querySelector(".p-p").value;
        var r = await sb.rpc("maj_produit_pro", { p_code: tr.dataset.code, p_prix: v === "" ? null : Number(v),
          p_actif: tr.querySelector(".p-a").checked, p_pro: tr.querySelector(".p-c").checked });
        msg("m-gestion", r.error ? r.error.message : "Produit enregistré.", !r.error);
      };
    });
  }

  // Équipe : lecture seule (table equipe, visible par l'équipe uniquement).
  async function tableEquipe() {
    var r = await sb.from("equipe").select("nom, role, created_at").order("created_at");
    var d = r.data || [];
    var lib = { gerant: "Gérant", assistant: "Assistant" };
    $("t-equipe").innerHTML = d.length ? d.map(function (m) {
      return "<tr><td>" + esc(m.nom) + "</td><td>" + esc(lib[m.role] || m.role) + "</td><td>" + D(m.created_at) + "</td></tr>";
    }).join("") : "<tr><td colspan='3' class='muted'>" + esc(r.error ? r.error.message : "Aucun membre.") + "</td></tr>";
  }

  charger();
})();
