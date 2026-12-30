/* Espace client VRAICHAN – ouverture de compte pro, ligne de crédit, commandes, paiements */
(function () {
  var C = window.VRAICHAN_COMPTES || {};
  var $ = function (id) { return document.getElementById(id); };
  var F = function (n) { return Math.round(n || 0).toLocaleString("fr-FR").replace(/[  ]/g, " ") + " F"; };
  var D = function (s) { return s ? new Date(s).toLocaleDateString("fr-FR") : "–"; };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var VUES = ["v-accueil", "v-attente", "v-client", "v-config"];
  function voir(v) { VUES.forEach(function (x) { $(x).classList.toggle("cache", x !== v); }); }
  function msg(id, t, ok) { var m = $(id); m.textContent = t || ""; m.className = "msg " + (ok ? "ok" : "err"); }
  function wa(t) { return "https://wa.me/" + C.WHATSAPP + "?text=" + encodeURIComponent(t); }
  var LIB = { en_attente: "En attente", valide: "Validé", suspendu: "Suspendu", nouvelle: "Reçue",
    confirmee: "Confirmée", livree: "Livrée", annulee: "Annulée", en_cours: "En cours", reussi: "Reçu", echoue: "Échoué",
    credit: "Crédit", comptant: "Comptant" };

  // Onglets
  document.querySelectorAll(".onglets button").forEach(function (b) {
    b.onclick = function () {
      document.querySelectorAll(".onglets button").forEach(function (x) { x.classList.toggle("actif", x === b); });
      ["o-ouvrir", "o-connexion"].forEach(function (o) { $(o).classList.toggle("cache", o !== b.dataset.o); });
    };
  });

  function fiche() {
    return { raison: $("raison").value.trim(), type: $("type").value, rccm: $("rccm").value.trim(), ncc: $("ncc").value.trim(),
      contact: $("contact").value.trim(), tel: $("tel").value.trim(), wa: $("wa").value.trim(), commune: $("commune").value.trim(),
      quartier: $("quartier").value.trim(), besoin: $("besoin").value.trim(), mail: $("mail").value.trim() };
  }
  function texteDemande(f) {
    return "Bonjour VRAICHAN, je demande l'ouverture d'un compte pro :\n- Raison sociale : " + f.raison +
      "\n- Type : " + f.type + "\n- RCCM : " + (f.rccm || "–") + "\n- N° contribuable : " + (f.ncc || "–") +
      "\n- Responsable : " + f.contact + "\n- Téléphone : " + f.tel + (f.wa ? "\n- WhatsApp : " + f.wa : "") +
      "\n- Commune / quartier : " + f.commune + (f.quartier ? ", " + f.quartier : "") +
      (f.besoin ? "\n- Besoin mensuel : " + f.besoin : "") + (f.mail ? "\n- E-mail : " + f.mail : "");
  }

  // ---------- Mode sans base (avant configuration Supabase) : la demande part par WhatsApp ----------
  if (!C.SUPABASE_URL || !C.SUPABASE_ANON_KEY || !window.supabase) {
    voir("v-accueil");
    $("v-config").classList.remove("cache");
    document.querySelector(".onglets").classList.add("cache");
    $("mdp").removeAttribute("minlength");
    $("bloc-identifiants").querySelector("div:last-child").classList.add("cache");
    $("f-ouvrir").onsubmit = function (e) {
      e.preventDefault();
      window.location.href = wa(texteDemande(fiche()));
    };
    return;
  }

  var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
  var produits = [], moi = null;

  // Prévient VRAICHAN par son registre des demandes, sans envoyer le client sur WhatsApp (26/12/2026)
  function prevenir(f) {
    if (!window.VDevis) return;
    VDevis.enregistrer({ type: "Ouverture de compte pro", nom: f.contact, tel: f.wa || f.tel || "", mail: f.mail || "", lieu: f.commune || "", registreSeul: true, sansPdf: true, details: [],
      lignes: [["Raison sociale", f.raison], ["Type", f.type], ["RCCM", f.rccm || "–"], ["N° contribuable", f.ncc || "–"], ["Téléphone", f.tel], ["Quartier", f.quartier || "–"], ["Besoin par mois", f.besoin || "–"]] });
  }

  // ---------- Inscription + demande ----------
  $("f-ouvrir").onsubmit = async function (e) {
    e.preventDefault();
    var f = fiche();
    if (!f.mail || $("mdp").value.length < 8) { msg("m-ouvrir", "Indiquez un e-mail et un mot de passe de 8 caractères minimum."); return; }
    msg("m-ouvrir", "Envoi en cours…", true);
    var s = await sb.auth.getSession();
    if (!s.data.session) {
      try { localStorage.setItem("vraichan_fiche", JSON.stringify(f)); } catch (x) {}
      var r = await sb.auth.signUp({ email: f.mail, password: $("mdp").value,
        options: { emailRedirectTo: location.href.split("#")[0].split("?")[0] } });
      if (r.error) { msg("m-ouvrir", r.error.message.indexOf("registered") >= 0 ? "Cet e-mail a déjà un compte : utilisez « J'ai déjà un compte »." : r.error.message); return; }
      if (!r.data.session) { msg("m-ouvrir", "Confirmez votre e-mail (lien reçu), puis connectez-vous pour terminer la demande.", true); return; }
    }
    var q = await envoyerDemande(f);
    if (q.error) { msg("m-ouvrir", q.error.message); return; }
    msg("m-ouvrir", "Demande enregistrée.", true);
    prevenir(f);
    charger();
  };

  $("f-connexion").onsubmit = async function (e) {
    e.preventDefault();
    msg("m-connexion", "Connexion…", true);
    var r = await sb.auth.signInWithPassword({ email: $("c-mail").value.trim(), password: $("c-mdp").value });
    if (r.error) { msg("m-connexion", "E-mail ou mot de passe incorrect."); return; }
    msg("m-connexion", "");
    charger();
  };
  $("oubli").onclick = async function (e) {
    e.preventDefault();
    var m = $("c-mail").value.trim();
    if (!m) { msg("m-connexion", "Saisissez d'abord votre e-mail."); return; }
    var r = await sb.auth.resetPasswordForEmail(m, { redirectTo: location.href.split("#")[0] });
    msg("m-connexion", r.error ? r.error.message : "Un lien de réinitialisation vous a été envoyé par e-mail.", !r.error);
  };
  $("lien-deco").onclick = async function (e) { e.preventDefault(); await sb.auth.signOut(); location.reload(); };

  function envoyerDemande(f) {
    return sb.rpc("demander_compte", { p_raison_sociale: f.raison, p_rccm: f.rccm, p_ncc: f.ncc, p_type: f.type,
      p_contact: f.contact, p_telephone: f.tel, p_whatsapp: f.wa, p_commune: f.commune, p_quartier: f.quartier, p_besoin: f.besoin })
      .then(function (q) { if (!q.error) { try { localStorage.removeItem("vraichan_fiche"); } catch (x) {} } return q; });
  }

  // ---------- Chargement selon l'état du compte ----------
  async function charger() {
    var s = await sb.auth.getSession();
    if (!s.data.session) { voir("v-accueil"); $("lien-deco").classList.add("cache"); return; }
    $("lien-deco").classList.remove("cache");
    $("bloc-identifiants").classList.add("cache");
    var r = await sb.from("client_moi").select("id,raison_sociale,rccm,ncc,type_client,contact_nom,telephone,whatsapp,email,commune,quartier,statut,plafond_credit,delai_jours").maybeSingle();
    if (r.error) { voir("v-attente"); $("attente-texte").innerHTML = "<h2>Compte momentanément indisponible</h2><p>Votre compte existe toujours. Réessayez dans quelques minutes, ou commandez sur WhatsApp.</p>"; $("wa-relance").href = wa("Bonjour VRAICHAN, mon compte pro ne s'ouvre pas. Je souhaite commander."); return; }
    moi = r.data;
    if (!moi) {   // connecté mais fiche pas encore envoyée
      var garde = null; try { garde = JSON.parse(localStorage.getItem("vraichan_fiche") || "null"); } catch (x) {}
      if (garde && garde.contact) {   // fiche remplie avant la confirmation de l'e-mail : on l'envoie maintenant
        var q = await envoyerDemande(garde);
        if (!q.error) { prevenir(garde); return charger(); }
      }
      voir("v-accueil");
      document.querySelector(".onglets").classList.add("cache");
      $("o-connexion").classList.add("cache"); $("o-ouvrir").classList.remove("cache");
      msg("m-ouvrir", "Complétez la fiche de votre entreprise pour envoyer la demande.", true);
      return;
    }
    if (moi.statut !== "valide") {
      voir("v-attente");
      $("attente-texte").innerHTML = moi.statut === "en_attente"
        ? "<h2>Demande reçue</h2><p>Merci " + esc(moi.contact_nom) + ". VRAICHAN vérifie votre dossier (RCCM, pièce du gérant) et vous appelle au " + esc(moi.telephone) + ". Gardez ces documents à portée de main.</p>"
        : "<h2>Compte suspendu</h2><p>Votre compte est suspendu pour l'instant. Contactez VRAICHAN pour en parler.</p>";
      $("wa-relance").href = wa("Bonjour VRAICHAN, je suis " + moi.contact_nom + " (" + moi.raison_sociale + "). Je vous écris au sujet de mon compte pro.");
      return;
    }
    voir("v-client");
    $("k-plafond").textContent = F(moi.plafond_credit);
    $("k-encours").textContent = F(moi.encours);
    $("k-dispo").textContent = F(moi.disponible);
    $("k-delai").textContent = moi.delai_jours + " jours";
    $("alerte-retard").classList.toggle("cache", !moi.en_retard);
    if (!produits.length) {
      var p = await sb.from("produits_pro").select("*").eq("actif", true).eq("commande_pro", true).order("ordre");
      produits = p.data || [];
      // Bélier : plus de palier 40 t depuis le 24/12/2026, la ligne « 20 à 39 t » vaut dès 20 t.
      produits.forEach(function (x) { if (/b[ée]lier/i.test(x.marque + " " + x.libelle)) x.libelle = x.libelle.replace("20 à 39 t", "20 t et plus"); });
      if (!$("lignes").children.length) ajouterLigne();
    }
    if (!virement) { var iv = await sb.from("infos_virement").select("*").maybeSingle(); virement = iv.data || {}; aideReglement(); }
    $("infos-paiement").innerHTML = (virement.rib || virement.iban ? "<b>Virement bancaire</b> : " + texteVirement(true) + "<br>" : "") + (C.PAIEMENT_ACTIF
      ? "Payez avec le bouton « Payer avec Wave » des commandes réglées par Wave. Virement et chèque : au nom de VRAICHAN SARL, avec la référence de commande ; VRAICHAN valide l'encaissement à réception."
      : "Pour payer : virement ou dépôt bancaire au nom de VRAICHAN SARL. Chèque, Wave et Orange Money (07 58 86 68 86) restent possibles, pas d'espèces. Indiquez la référence de la commande et envoyez la preuve sur <a href=\"https://wa.me/" + C.WHATSAPP + "\">WhatsApp</a>. Le paiement en ligne arrive bientôt.");
    historique();
  }

  // ---------- Commande ----------
  /* Prix du ciment toujours seul (règle du 26/12/2026) : la livraison se discute à part, jamais dans le total.
     Dans la base, d'anciennes lignes Dangote comptent encore le transport : elles ne sont plus proposées
     quand la ligne « à charger à l'usine » de la même classe existe. */
  function dangoteCamion(p) { return /dangote/i.test(p.marque + " " + p.libelle) && /votre camion/i.test(p.libelle); }
  function transportInclus(p) { return /dangote/i.test(p.marque + " " + p.libelle) && !dangoteCamion(p) && (Number(p.prix) === 79000 || Number(p.prix) === 85000) ? 4000 : 0; }
  function avecCamion() { return $("zone").value === "Avec mon camion"; }
  function produitsVisibles() {
    return produits.filter(function (p) { return !transportInclus(p) || !produits.some(function (x) { return dangoteCamion(x) && classe(x) === classe(p); }); });
  }
  function optionsProduits() {
    return produitsVisibles().map(function (p) {
      return "<option value='" + esc(p.code) + "'>" + esc(p.libelle) + " – " + F(p.prix - transportInclus(p)) + "/" + esc(p.unite) + (transportInclus(p) ? " + livraison Abidjan " + F(transportInclus(p)) + "/" + esc(p.unite) : "") + "</option>"; }).join("");
  }
  function classe(p) { return (p.libelle.match(/\d\d[.,]\d/) || [""])[0].replace(",", "."); }
  function majLignes() {
    var vus = produitsVisibles();
    Array.prototype.forEach.call(document.querySelectorAll(".ligne-cmd .l-p"), function (s) {
      var avant = produits.find(function (x) { return x.code === s.value; });
      s.innerHTML = optionsProduits();
      if (!avant) return;
      var apres = vus.indexOf(avant) >= 0 ? avant : vus.find(function (x) { return /dangote/i.test(x.marque + " " + x.libelle) && classe(x) === classe(avant); });
      if (apres) s.value = apres.code;
    });
  }
  function ajouterLigne() {
    var d = document.createElement("div");
    d.className = "ligne-cmd";
    d.innerHTML = "<div><label>Produit</label><select class='l-p'>" + optionsProduits() +
      "</select></div><div><label>Quantité</label><input class='l-q' type='number' min='0' step='1' inputmode='numeric'></div>" +
      "<button type='button' class='btn l p l-x' title='Retirer'>×</button>";
    $("lignes").appendChild(d);
    d.querySelector(".l-x").onclick = function () { d.remove(); totalEstime(); };
    d.querySelector(".l-p").onchange = totalEstime; d.querySelector(".l-q").oninput = totalEstime;
  }
  $("ajout-ligne").onclick = ajouterLigne;
  function lignes() {
    return Array.prototype.map.call(document.querySelectorAll(".ligne-cmd"), function (d) {
      return { code: d.querySelector(".l-p").value, qte: Number(d.querySelector(".l-q").value) };
    }).filter(function (l) { return l.qte > 0; });
  }
  var virement = null;
  function texteVirement(html) {
    var v = virement || {}, e = html ? esc : function (x) { return x; };
    if (!v.rib && !v.iban) return "Virement au nom de VRAICHAN SARL (coordonnées bancaires envoyées par VRAICHAN sur WhatsApp).";
    return "au nom de " + e(v.titulaire || "VRAICHAN SARL") + (v.banque ? ", " + e(v.banque) + (v.agence ? " (" + e(v.agence) + ")" : "") : "") +
      (v.rib ? ", RIB " + e(v.rib) : "") + (v.iban ? ", IBAN " + e(v.iban) : "") + (v.bic ? ", BIC " + e(v.bic) : "") + ".";
  }
  var REG = { wave: "Wave / Orange Money", virement: "Virement bancaire", cheque: "Chèque", especes: "Espèces" };
  function aideReglement() {
    var v = $("reglement").value, t;
    if (v === "wave") t = C.PAIEMENT_ACTIF ? "Vous payez avec le bouton « Payer avec Wave » de la commande." : "Après la commande, touchez « Payer » dans vos commandes : le montant part avec le bouton Wave. Orange Money : 07 58 86 68 86 (VRAICHAN SARL). Encaissement validé par VRAICHAN à réception.";
    else if (v === "virement") t = texteVirement(false) + " Un dépôt au guichet sur ce compte convient aussi. Mettez la référence de la commande dans le libellé. Encaissement validé par VRAICHAN à réception.";
    else t = "Chèque à l'ordre de " + (C.ORDRE_CHEQUE || "VRAICHAN SARL") + ", remis au dépôt avant l'enlèvement ou la livraison. Encaissement validé par VRAICHAN.";
    $("aide-reglement").textContent = t;
  }
  $("reglement").onchange = aideReglement; aideReglement();
  function totalEstime() {
    var t = lignes().reduce(function (s, l) { var p = produits.find(function (x) { return x.code === l.code; }); return s + (p ? p.prix * l.qte : 0); }, 0);
    var tr = transportCommande();
    $("detail-total").textContent = tr ? "Ciment : " + F(t - tr) + " · Livraison à Abidjan, en option : " + F(tr) : t && !avecCamion() ? "Prix sans la livraison : on en discute ensemble, à part." : "";
    $("total").textContent = F(t);
    return t;
  }
  function transportCommande() { return lignes().reduce(function (s, l) { var p = produits.find(function (x) { return x.code === l.code; }); return s + (p ? transportInclus(p) * l.qte : 0); }, 0); }
  /* Bélier partout, et Guépard à Abidjan : seulement avec le camion du client (décisions du 24/12/2026). */
  function refusLivraison() {
    var zone = $("zone").value, ps = lignes().map(function (l) { return produits.find(function (x) { return x.code === l.code; }); }).filter(Boolean);
    if (zone === "Avec mon camion") return "";
    var noms = ps.filter(function (p) {
      var t = [p.marque, p.libelle].join(" "); return /b[ée]lier/i.test(t) || (zone === "Abidjan" && /gu[ée]pard/i.test(t)); }).map(function (p) { return p.libelle; });
    return noms.length ? noms.join(" et ") + " : seulement avec votre camion. Choisissez « Sans livraison, je viens avec mon camion », ou prenez du ciment Dangote pour être livré." : "";
  }
  function lieuComplet() { var z = $("zone").value, l = $("lieu").value.trim(); return z === "Avec mon camion" ? z : z + " : " + l; }
  $("zone").onchange = function () {
    var camion = $("zone").value === "Avec mon camion";
    $("bloc-lieu").classList.toggle("cache", camion); $("lieu").required = !camion;
    majLignes(); totalEstime(); msg("m-commande", refusLivraison());
  };
  $("f-commande").onsubmit = async function (e) {
    e.preventDefault();
    var ls = lignes();
    if (!ls.length) { msg("m-commande", "Indiquez au moins une quantité."); return; }
    var refus = refusLivraison();
    if (refus) { msg("m-commande", refus); return; }
    msg("m-commande", "Envoi…", true);
    var r = await sb.rpc("passer_commande", { p_lignes: ls, p_mode: $("mode").value, p_lieu: lieuComplet(), p_reglement: $("reglement").value });
    if (r.error) { msg("m-commande", r.error.message); return; }
    var c = r.data[0];
    var reg = $("reglement").value;
    msg("m-commande", "Commande " + c.ref + " enregistrée (" + F(c.total) + "). VRAICHAN vous confirme " + (avecCamion() ? "l'enlèvement." : "la livraison et son prix, à part.") +
      (reg === "virement" ? " Libellé du virement : " + c.ref + ". Coordonnées et ordre de virement : bouton « Payer par virement » dans Mes commandes." : reg === "cheque" ? " Notez " + c.ref + " au dos du chèque." : ""), true);
    var tr = transportCommande();
    var detail = ls.map(function (l) { var p = produits.find(function (x) { return x.code === l.code; }); return "- " + (p ? p.libelle : l.code) + " : " + l.qte + " " + (p ? p.unite : ""); }).join("\n");
    window.open(wa("Bonjour VRAICHAN, nouvelle commande " + c.ref + " (" + moi.raison_sociale + ") :\n" + detail +
      (tr ? "\nCiment : " + F(c.total - tr) + "\nLivraison à Abidjan, en option : " + F(tr) : "") + "\nTotal" + (tr || avecCamion() ? "" : ", sans la livraison") + " : " + F(c.total) + "\nPaiement : " + LIB[$("mode").value] + " – " + REG[$("reglement").value] + (avecCamion() ? "\nSans livraison : je viens avec mon camion" : "\nLivraison sur chantier, à discuter : " + lieuComplet())), "_blank");
    $("lignes").innerHTML = ""; ajouterLigne(); totalEstime();
    charger();
  };

  // ---------- Historique et paiement ----------
  async function historique() {
    var r = await sb.from("commandes_pro").select("*").order("cree_le", { ascending: false }).limit(100);
    var cs = r.data || [];
    var auj = new Date().toISOString().slice(0, 10);
    $("t-commandes").innerHTML = cs.length ? cs.map(function (c) {
      var reste = c.total - c.montant_paye;
      var retard = c.mode === "credit" && reste > 0 && c.echeance && c.echeance < auj && c.statut !== "annulee";
      var payer = C.PAIEMENT_ACTIF && (c.reglement || "wave") === "wave" && reste > 0 && c.statut !== "annulee"
        ? "<button class='btn o p' data-payer='" + c.id + "' data-reste='" + reste + "'>Payer avec " + esc(C.PAIEMENT_NOM) + "</button>" : ""
      /* Sans paiement en ligne branché : page de paiement avec la référence et le montant déjà remplis. */
      if (!C.PAIEMENT_ACTIF && c.reglement === "wave" && reste > 0 && c.statut !== "annulee")
        payer = c.statut !== "confirmee" && c.statut !== "livree" && c.lignes.some(function (l) { return /big ?cim|gu[ée]pard|diamond/i.test(l.libelle); }) ? "<span class='muted'>Stock à confirmer avant de payer</span>"
          : "<a class='btn o p' href='payer.html?ref=" + encodeURIComponent(c.ref) + "&amp;montant=" + Math.round(reste) + "'>Payer " + F(Math.round(reste)) + "</a>";
      if (c.reglement === "virement" && reste > 0 && c.statut !== "annulee")
        payer = "<a class='btn o p' href='paiement.html?c=" + encodeURIComponent(c.id) + "'>Payer par virement</a>";
      if (reste > 0 && c.statut !== "annulee") payer += " <button class='btn v p' data-preuve='" + esc(c.ref) + "'>Envoyer la preuve</button>";
      if (Number(c.montant_paye) > 0) payer += " <a class='btn l p' target='_blank' href='recu.html?c=" + encodeURIComponent(c.id) + "'>Reçu</a>";
      return "<tr><td><b>" + esc(c.ref) + "</b><br><span class='muted'>" + LIB[c.mode] + " · " + (REG[c.reglement] || "") + "</span></td><td>" + D(c.cree_le) + "</td><td>" +
        c.lignes.map(function (l) { return esc(l.libelle) + " × " + l.qte + " " + esc(l.unite); }).join("<br>") + "</td><td>" + F(c.total) +
        "</td><td>" + (reste > 0 ? F(reste) : "Payé") + "</td><td>" + (c.echeance ? D(c.echeance) : "–") + "</td><td><span class='badge " +
        (retard ? "retard'>En retard" : c.statut + "'>" + LIB[c.statut]) + "</span></td><td>" + payer + "</td></tr>";
    }).join("") : "<tr><td colspan='8' class='muted'>Aucune commande pour l'instant.</td></tr>";
    document.querySelectorAll("[data-payer]").forEach(function (b) { b.onclick = function () { payer(b.dataset.payer, Number(b.dataset.reste), b); }; });

    document.querySelectorAll("[data-preuve]").forEach(function (b) { b.onclick = function () { envoyerPreuve(b); }; });

    var p = await sb.from("paiements_pro").select("*").order("cree_le", { ascending: false }).limit(100);
    var refs = {}; cs.forEach(function (c) { refs[c.id] = c.ref; });
    niveauCredit(cs, p.data || []);
    var ps = (p.data || []).filter(function (x) { return x.statut !== "en_cours"; });
    $("t-paiements").innerHTML = ps.length ? ps.map(function (x) {
      return "<tr><td>" + D(x.confirme_le || x.cree_le) + "</td><td>" + esc(refs[x.commande_id] || "") + "</td><td>" + F(x.montant) +
        "</td><td>" + esc(x.moyen) + "</td><td><span class='badge " + x.statut + "'>" + LIB[x.statut] + "</span></td></tr>";
    }).join("") : "<tr><td colspan='5' class='muted'>Aucun paiement enregistré.</td></tr>";
  }

  // Niveau de crédit (js/niveaux-credit.js) : progression visible, le crédit reste sur dossier et validé par VRAICHAN.
  function niveauCredit(cs, ps) {
    var N = window.VRAICHAN_NIVEAUX; if (!N || !$("niv-texte")) return;
    var r = N.calculer(cs, ps), t = [];
    t.push("Commandes payées comptant : <b>" + r.comptant + "</b>. Commandes payées à temps : <b>" + r.aTemps + "</b>.");
    if (r.niveau) t.push("Niveau atteint : <b>" + r.niveau.n + "</b>, crédit possible jusqu'à " + F(r.niveau.plafond) + ", sur dossier.");
    if (r.suivant) t.push("Encore <b>" + r.manque + "</b> commande" + (r.manque > 1 ? "s" : "") + (r.suivant.comptant ? " payée" + (r.manque > 1 ? "s" : "") + " comptant" : " payée" + (r.manque > 1 ? "s" : "") + " à temps") + " pour le niveau " + r.suivant.n + " (jusqu'à " + F(r.suivant.plafond) + ").");
    else t.push("Vous êtes au plus haut niveau.");
    var auj = new Date().toISOString().slice(0, 10);
    var retard = cs.some(function (c) { return c.mode === "credit" && c.statut !== "annulee" && c.echeance && c.echeance < auj && c.total - c.montant_paye > 0; });
    if (retard) t.push("<b>Crédit bloqué</b> tant que la facture en retard n'est pas réglée.");
    t.push("Votre plafond accordé aujourd'hui : <b>" + F(moi ? moi.plafond_credit : 0) + "</b>.");
    $("niv-texte").innerHTML = t.join(" ");
    var but = r.suivant ? (r.suivant.comptant || r.suivant.aTemps) : 1, fait = r.suivant ? (r.suivant.comptant ? r.comptant : r.aTemps) : 1;
    $("niv-barre").style.width = Math.min(100, Math.round(fait / but * 100)) + "%";
  }

  // Preuve de virement ou de paiement : dépôt privé (supabase/preuves-paiement.sql), lisible par le client et l'équipe VRAICHAN.
  var TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
  function envoyerPreuve(bouton) {
    var ch = document.createElement("input"); ch.type = "file"; ch.accept = Object.keys(TYPES).join(",");
    ch.onchange = async function () {
      var f = ch.files[0]; if (!f) return;
      if (!TYPES[f.type]) { alert("Choisissez une photo (JPG, PNG) ou un PDF."); return; }
      if (f.size > 5242880) { alert("Fichier trop lourd : 5 Mo au maximum."); return; }
      var texte = bouton.textContent; bouton.disabled = true; bouton.textContent = "Envoi…";
      var u = await sb.auth.getUser(), id = u.data && u.data.user && u.data.user.id;
      var r = id ? await sb.storage.from("preuves").upload(id + "/" + bouton.dataset.preuve.replace(/[^A-Za-z0-9-]/g, "") + "_" + Date.now() + "." + TYPES[f.type], f, { contentType: f.type }) : { error: true };
      bouton.disabled = false;
      if (r.error) { bouton.textContent = texte; alert("La preuve n'est pas partie. Réessayez, ou envoyez-la sur WhatsApp au 07 58 86 68 86."); return; }
      bouton.textContent = "Preuve envoyée";
      alert("Preuve reçue pour la commande " + bouton.dataset.preuve + ". Le paiement est validé quand l'argent est arrivé sur notre compte.");
    };
    ch.click();
  }

  async function payer(id, reste, bouton) {
    var saisie = prompt("Montant à payer maintenant (reste : " + F(reste) + ")", String(reste));
    if (saisie === null) return;
    var montant = Math.round(Number(String(saisie).replace(/\s/g, "")));
    if (!(montant > 0 && montant <= reste)) { alert("Montant invalide."); return; }
    bouton.disabled = true; bouton.textContent = "Ouverture du paiement…";
    var r = await sb.functions.invoke("paiement", { body: { commande_id: id, montant: montant, retour: location.href.split("#")[0] } });
    if (r.error || !r.data || !r.data.url) {
      bouton.disabled = false; bouton.textContent = "Payer avec " + C.PAIEMENT_NOM;
      alert("Le paiement en ligne n'a pas pu démarrer. Réessayez ou payez par Wave / virement et envoyez la preuve sur WhatsApp.");
      return;
    }
    window.location.href = r.data.url;
  }

  if (/[?&]paiement=ok/.test(location.search)) {
    var b = document.createElement("div"); b.className = "alerte v";
    b.textContent = "Paiement reçu par l'opérateur : il apparaîtra dans « Mes paiements » dès sa confirmation (quelques minutes).";
    document.querySelector("main .wrap").insertBefore(b, $("v-accueil"));
  }
  sb.auth.onAuthStateChange(function (ev) { if (ev === "PASSWORD_RECOVERY") { var n = prompt("Nouveau mot de passe (8 caractères mini)"); if (n) sb.auth.updateUser({ password: n }).then(charger); } });
  charger();
})();
