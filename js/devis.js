/* Demandes et devis du site : le client remplit, reçoit son numéro et son devis à l'écran (et en PDF). WhatsApp reste un choix, jamais une obligation (26/12/2026).
   Chaque demande va dans la base VRAICHAN (page gestion) et dans le registre Google, les mêmes que l'appli.
   Un lien wa.me avec data-devis="Objet" devient un formulaire : « - Champ : » vide = une question, « - Champ : valeur » = une ligne du devis. Sans JavaScript, le lien WhatsApp marche encore. */
(function () {
  var d = document, WA = "2250758866886", BASE = "https://kcudisouwysvjtuqhlvq.supabase.co", CLE = "sb_publishable_VwjiChOrS1XuZmRjbB8-uw_2pnTVVNl",
    REGISTRE = "https://docs.google.com/forms/d/e/1FAIpQLSd3ywPk0qtAkMg-VZYLWu62IgipcyeQwcHjoOKaGv2W6wMFyw/formResponse",
    CH = { ref: "entry.1409002146", type: "entry.1849156257", nom: "entry.1896316050", tel: "entry.551562255", mail: "entry.558758367", lieu: "entry.553847820", details: "entry.685000502" },
    PAGE = "https://vraichan.github.io/vraichan-app/devis.html", fen = null, retour = null,
    ENVOI_MAIL = false; /* true seulement quand la fonction « envoyer-devis » est installée dans Supabase et essayée. */
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); };
  var mem = function (k, v) { try { if (v === undefined) return localStorage.getItem(k) || ""; localStorage.setItem(k, v); } catch (e) { return ""; } };
  var propre = function (s) { return String(s || "").replace(/[\u00a0\u202f]/g, " ").trim(); };
  function ref() { var n = new Date(), p = function (x) { return ("0" + x).slice(-2); }, a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", s = ""; for (var i = 0; i < 4; i++) s += a.charAt(Math.floor(Math.random() * a.length)); return "DV-" + String(n.getFullYear()).slice(2) + p(n.getMonth() + 1) + p(n.getDate()) + "-" + s; }
  function quand() { return new Date().toLocaleString("fr-FR", { timeZone: "Africa/Abidjan", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", ""); }
  /* Un mail, un numéro WhatsApp, ou les deux : le devis part sur ce que le client a donné (règle du 26/12/2026). */
  function verifier(c) {
    var n = c.tel.replace(/\D/g, "").length;
    if (c.nom.length < 2) return ["nom", "Écrivez votre nom ou celui de votre entreprise."];
    if (!c.tel && !c.mail) return ["tel", "Donnez votre numéro WhatsApp ou votre mail, pour recevoir la réponse."];
    if (c.tel && (n < 8 || n > 15)) return ["tel", "Ce numéro n'est pas complet. Exemple : 07 00 00 00 00."];
    if (c.mail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.mail)) return ["mail", "Vérifiez votre adresse mail."];
    return null;
  }
  function canaux(c) { return [c.mail && "par mail à " + c.mail, c.tel && "sur WhatsApp au " + c.tel].filter(Boolean).join(" et "); }
  function minuteur(p) { return Promise.race([p, new Promise(function (o, n) { setTimeout(function () { n(new Error("trop long")); }, 20000); })]); }
  function enregistrer(q) {
    q.ref = q.ref || ref(); q.date = q.date || quand();
    q.lien = PAGE + "#" + btoa(unescape(encodeURIComponent(JSON.stringify({ ref: q.ref, date: q.date, type: q.type, nom: q.nom, tel: q.tel, mail: q.mail, lieu: q.lieu, lignes: q.lignes, details: q.details })))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    var envois = [], f = new URLSearchParams(), rep = "Réponse à envoyer " + canaux(q);
    f.append(CH.ref, q.ref); f.append(CH.type, q.type); f.append(CH.nom, q.nom); f.append(CH.tel, q.tel); f.append(CH.mail, q.mail); f.append(CH.lieu, q.lieu || "");
    f.append(CH.details, q.lignes.map(function (l) { return l[0] + " : " + l[1]; }).concat(q.details, rep).join("\n") + (q.sansPdf ? "" : "\n\nPDF : " + q.lien));
    envois.push(minuteur(fetch(REGISTRE, { method: "POST", mode: "no-cors", body: f })));
    /* La base demande un numéro : une demande avec un mail seul reste dans le registre. */
    if (!q.registreSeul && q.tel) envois.push(minuteur(fetch(BASE + "/rest/v1/rpc/enregistrer_demande", { method: "POST", headers: { "Content-Type": "application/json", apikey: CLE, Authorization: "Bearer " + CLE },
      body: JSON.stringify({ p_ref: q.ref, p_type: q.type, p_nom: q.nom, p_tel: q.tel, p_mail: q.mail, p_lieu: q.lieu || "", p_lignes: q.lignes, p_details: q.details.concat(rep), p_lien: q.lien, p_canal: "site" }) }).then(function (r) { if (!r.ok) throw new Error("base " + r.status); })));
    return Promise.all(envois.map(function (p) { return p.then(function () { return true; }, function () { return false; }); })).then(function (r) { return r.indexOf(true) >= 0; });
  }
  /* Envoi automatique par mail : on dit « parti » seulement si le service répond « envoye ». */
  function envoyerMail(q) {
    if (!ENVOI_MAIL) return;
    minuteur(fetch(BASE + "/functions/v1/envoyer-devis", { method: "POST", headers: { "Content-Type": "application/json", apikey: CLE }, body: JSON.stringify({ ref: q.ref, type: q.type, nom: q.nom, tel: q.tel, mail: q.mail, lieu: q.lieu, lignes: q.lignes, details: q.details, lien: q.lien, sansPdf: !!q.sansPdf }) }).then(function (r) { return r.json(); }))
      .then(function (r) { var z = fen && fen.querySelector("[data-mail]"); if (r.etat === "envoye" && z) z.textContent = "✉️ C'est parti aussi par mail à " + q.mail + ". Regardez dans les indésirables si vous ne le voyez pas."; }, function () {});
  }
  function messageWa(q) { return "Bonjour VRAICHAN, je vous écris pour ma demande " + q.ref + " :\n" + q.type + q.lignes.map(function (l) { return "\n- " + l[0] + " : " + l[1]; }).join("") + q.details.map(function (x) { return "\n- " + x; }).join("") + "\n\nNom : " + q.nom; }
  function fenetre() {
    if (fen) return fen;
    var s = d.createElement("style");
    s.textContent = "#dvf{margin:auto;border:0;border-radius:16px;padding:0;width:min(480px,calc(100vw - 20px));max-height:92vh;max-height:92dvh;overflow:auto;color:#182416;background:#fff;font-size:17px;line-height:1.4}#dvf::backdrop{background:rgba(10,20,8,.65)}#dvf .c{padding:18px 18px 22px}#dvf h3{font-size:23px;line-height:1.2;margin:0 52px 6px 0;color:#24471b}#dvf p{margin:0 0 12px}#dvf .x{position:sticky;top:8px;float:right;margin:8px 8px 0 0;width:46px;height:46px;min-height:0;padding:0;border-radius:50%;border:0;background:#24471b;color:#fff;font-size:22px;cursor:pointer;z-index:2}" +
      "#dvf dl+form{margin-top:4px}#dvf label{display:block;font-weight:700;margin:0 0 12px;font-size:16px}#dvf label small{display:block;font-weight:500;color:#566251;font-size:14.5px}#dvf input,#dvf textarea{display:block;width:100%;box-sizing:border-box;min-height:50px;font:inherit;font-weight:500;padding:10px 12px;margin-top:4px;border:1.5px solid #9aa894;border-radius:10px;background:#fff;color:#182416}#dvf .bad{border-color:#b3261e}#dvf .err{color:#b3261e;font-weight:700}#dvf .err:empty,#dvf [data-mail]:empty{display:none}" +
      "#dvf .b{display:flex;align-items:center;justify-content:center;width:100%;box-sizing:border-box;min-height:56px;margin:10px 0 0;padding:10px 14px;border:0;border-radius:12px;background:#f09a3e;color:#182416;font:inherit;font-size:18px;font-weight:800;text-decoration:none;text-align:center;cursor:pointer}#dvf .b.s{background:#fff;color:#157a3c;border:2px solid #157a3c;font-size:16.5px;min-height:50px}#dvf .b.f{background:none;color:#24471b;text-decoration:underline;font-size:16px;min-height:44px}#dvf .b[disabled]{opacity:.6}" +
      "#dvf dl{margin:0 0 12px;border:1px solid #d9e0d5;border-radius:12px;overflow:hidden}#dvf dl div{display:flex;justify-content:space-between;gap:14px;padding:9px 12px;border-bottom:1px solid #e6ebe3}#dvf dl div:last-child{border:0}#dvf dt{font-weight:600;overflow-wrap:anywhere}#dvf dd{margin:0;text-align:right;overflow-wrap:anywhere;min-width:42%}#dvf dl .t{background:#edf3e8;font-size:19px}#dvf dl .t dt,#dvf dl .t dd{font-weight:800}#dvf .num{display:inline-block;background:#edf3e8;border-radius:8px;padding:4px 10px;font-weight:800}";
    d.head.appendChild(s);
    fen = d.createElement("dialog"); fen.id = "dvf"; fen.setAttribute("aria-label", "Votre demande"); d.body.appendChild(fen);
    fen.addEventListener("click", function (e) { if (e.target.closest(".x,.f")) fen.close(); });
    fen.addEventListener("close", function () { if (retour) try { retour.focus(); } catch (e) {} });
    return fen;
  }
  function montrer(html) { var f = fenetre(); f.innerHTML = '<button type="button" class="x" aria-label="Fermer">✕</button><div class="c">' + html + "</div>"; if (!f.open) { retour = d.activeElement; f.showModal(); } f.scrollTop = 0; return f; }
  function liste(q) {
    var r = q.lignes.map(function (l) { return '<div' + (/^total/i.test(l[0]) ? ' class="t"' : "") + "><dt>" + esc(l[0]) + "</dt><dd>" + esc(l[1]) + "</dd></div>"; }).join("") + q.details.map(function (x) { return "<div><dt>" + esc(x) + "</dt></div>"; }).join("");
    return r ? "<dl>" + r + "</dl>" : "";
  }
  function fini(q) {
    var prix = q.lignes.some(function (l) { return /^total/i.test(l[0]) && /\d/.test(l[1]); });
    var f = montrer('<h3 tabindex="-1">' + esc(q.titre || (prix ? "Voici votre devis" : "Demande reçue")) + '</h3><p>Merci ' + esc(q.nom) + '. Votre numéro : <span class="num">' + q.ref + "</span></p>" + liste(q) +
      "<p>" + (q.sansPdf ? "" : prix ? "Prix affichés aujourd'hui sur le site. Nous confirmons le prix, le stock et la livraison avant votre paiement. " : /devis|prix/i.test(q.type) ? "Nous préparons le prix. Ne payez rien avant notre réponse. " : "Nous étudions votre demande. ") + "Nous vous répondons <b>" + esc(canaux(q)) + "</b>.</p><p data-mail role=\"status\"></p>" +
      (q.sansPdf ? "" : '<button type="button" class="b" data-pdf>⬇️ Télécharger en PDF</button>') +
      '<a class="b s" target="_blank" rel="noopener" href="https://wa.me/' + WA + "?text=" + encodeURIComponent(messageWa(q)) + '">💬 Discuter sur WhatsApp, si vous voulez</a><button type="button" class="b f">Fermer</button>');
    f.querySelector("h3").focus();
    var b = f.querySelector("[data-pdf]");
    if (b) b.onclick = function () {
      if (!window.DevisPDF || !DevisPDF.direct) { window.open(q.lien, "_blank") || (location.href = q.lien); return; }
      b.disabled = true; DevisPDF.telecharger(q, "/logo.png").then(function () { b.disabled = false; }, function () { b.disabled = false; window.open(q.lien, "_blank") || (location.href = q.lien); });
    };
  }
  /* Envoie une demande déjà remplie. Rend une promesse : true si elle est bien partie. */
  function envoyer(q) {
    q.lignes = (q.lignes || []).map(function (l) { return [propre(l[0]), propre(l[1])]; }); q.details = (q.details || []).map(propre).filter(Boolean);
    q.tel = q.tel || ""; q.mail = q.mail || ""; q.lieu = q.lieu || "";
    mem("vraichan_nom", q.nom); if (q.tel) mem("vraichan_tel", q.tel); if (q.mail) mem("vraichan_mail", q.mail);
    return enregistrer(q).then(function (ok) {
      if (ok) { fini(q); envoyerMail(q); return true; }
      return false;
    });
  }
  var PANNE = "Votre demande n'est pas partie : vérifiez internet, puis touchez encore le bouton. Vous pouvez aussi nous appeler au 27 22 49 82 31.";
  /* Ouvre le petit formulaire : les questions du produit, puis le nom et le mail ou WhatsApp. */
  function demander(o) {
    o.lignes = o.lignes || []; o.details = o.details || []; o.champs = o.champs || [];
    var f = montrer("<h3>" + esc(o.type) + "</h3>" + liste(o) + '<form novalidate>' + o.champs.map(function (c, i) { return "<label>" + esc(c) + '<input data-c="' + i + '" maxlength="300"></label>'; }).join("") +
      '<label>Votre nom ou entreprise<input name="nom" autocomplete="name" maxlength="120"></label><label>Votre numéro WhatsApp<input name="tel" type="tel" autocomplete="tel" maxlength="30" placeholder="07 00 00 00 00"></label><label>Votre mail<input name="mail" type="email" autocomplete="email" maxlength="120"><small>Un seul suffit : WhatsApp ou mail. Si vous donnez les deux, nous répondons sur les deux.</small></label><p class="err" role="alert"></p><button class="b" type="submit">' + esc(o.bouton || "Recevoir mon devis") + "</button></form>"),
      m = f.querySelector("form"), er = f.querySelector(".err"), b = f.querySelector("button[type=submit]");
    m.elements.nom.value = mem("vraichan_nom"); m.elements.tel.value = mem("vraichan_tel"); m.elements.mail.value = mem("vraichan_mail");
    m.oninput = function (e) { e.target.classList.remove("bad"); er.textContent = ""; };
    m.onsubmit = function (e) {
      e.preventDefault(); if (b.disabled) return;
      var c = { nom: m.elements.nom.value.trim(), tel: m.elements.tel.value.trim(), mail: m.elements.mail.value.trim() }, v = verifier(c);
      if (v) { er.textContent = v[1]; m.elements[v[0]].classList.add("bad"); m.elements[v[0]].focus(); return; }
      var q = { ref: o.ref, date: o.date, type: o.type, titre: o.titre, sansPdf: o.sansPdf, registreSeul: o.registreSeul, nom: c.nom, tel: c.tel, mail: c.mail, lieu: "", lignes: o.lignes.slice(), details: o.details.slice() };
      o.champs.forEach(function (n, i) { var x = propre(m.querySelector('[data-c="' + i + '"]').value); if (!x) return; if (/ville|commune/i.test(n)) q.lieu = x; q.lignes.push([n.replace(/ \([^)]*\)/g, ""), x]); });
      b.disabled = true; b.textContent = "Envoi…";
      envoyer(q).then(function (ok) { if (!ok) { o.ref = q.ref; o.date = q.date; b.disabled = false; b.textContent = "Réessayer"; er.textContent = PANNE; } });
    };
  }
  /* Lit le message préparé d'un lien WhatsApp et le range en questions et en lignes de devis. */
  function lire(t) {
    var o = { lignes: [], champs: [], details: [] };
    t.split("\n").forEach(function (l, i) {
      l = propre(l); if (!l || /^(Merci|Estimation)/.test(l)) return;
      if (!i || /^Bonjour/.test(l)) { l = l.replace(/^Bonjour[^,]*, */, ""); var k = l.indexOf(" : "); if (k > 0) o.details.push(l.slice(k + 3).replace(/ Photo : \S+$/, "").replace(/\.$/, "")); return; }
      var m = l.match(/^- (.+?) ?: ?(.*)$/);
      if (!m) { o.details.push(l.replace(/^- /, "")); return; }
      if (/^nom\b/i.test(m[1])) return;
      if (m[2] && !/^(oui \/ non|le mien \/ livraison)$/.test(m[2])) o.lignes.push([m[1], m[2]]); else o.champs.push(m[1] + (m[2] ? " (" + m[2].replace(" / ", " ou ") + ")" : ""));
    });
    return o;
  }
  d.addEventListener("click", function (e) {
    var a = e.target.closest("a[data-devis]"); if (!a || !window.HTMLDialogElement || !window.fetch || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    var o = lire(new URL(a.href).searchParams.get("text") || ""), autre = a.closest("dialog[open]"); o.type = a.dataset.devis;
    if (a.dataset.bouton) o.bouton = a.dataset.bouton;
    if (a.hasAttribute("data-simple")) { o.sansPdf = true; o.registreSeul = true; o.titre = "Bien reçu"; }
    if (!autre) return demander(o);
    /* La fiche ouverte se ferme d'abord : le bouton retour du téléphone garde le bon ordre (js/nav.js). */
    var fait = 0, suite = function () { if (!fait++) setTimeout(function () { demander(o); }, 30); };
    addEventListener("popstate", suite, { once: true }); setTimeout(suite, 350); autre.close();
  });
  if (d.body) fenetre();
  window.VDevis = { demander: demander, envoyer: envoyer, verifier: verifier, lire: lire, enregistrer: enregistrer, PANNE: PANNE };
})();
