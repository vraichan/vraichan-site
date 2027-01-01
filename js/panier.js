/* Panier du site (demande du gérant, 30/12/2026) : « Ajouter au panier », « Voir le panier », puis une seule commande dans l'appli.
   Prix et règles : js/catalogue.js, fabriqué depuis l'appli par outils/catalogue.js. L'appli refait le calcul à la commande.
   Sans JavaScript, chaque bouton ouvre l'appli avec le produit, comme avant. */
(function () {
  var C = window.VRCAT, d = document; if (!C || !d.createElement("dialog").showModal) return;
  var APPLI = "https://vraichan.github.io/vraichan-app/", CLE = "vraichan_panier_site", R = C.R, etat = { l: {}, mode: "camion" };
  var DANGOTE = { "32.5": "Ciment Dangote CEM II 32.5R", "42.5": "Ciment Dangote CEM II 42.5N" };
  function lire() { try { var x = JSON.parse(localStorage.getItem(CLE) || "null"); etat = { l: {}, mode: "camion" };
    if (x && x.l && Date.now() - x.d < 30 * 864e5) { Object.keys(x.l).forEach(function (n) { if (C.p.hasOwnProperty(n) && x.l[n] > 0) etat.l[n] = +x.l[n]; }); etat.mode = x.mode === "livraison" ? "livraison" : "camion"; etat.parti = x.parti; } } catch (e) {} }
  function garder() { try { localStorage.setItem(CLE, JSON.stringify({ l: etat.l, mode: etat.mode, parti: etat.parti, d: Date.now() })); } catch (e) {} }
  function N(n) { return n.toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " "); }
  function F(n) { return N(Math.round(n)) + " F"; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function marque(p) { return C.m[p.m]; }
  function noms() { return Object.keys(etat.l); }

  /* Mêmes règles de quantité que l'appli. */
  function fixer(n, v) {
    var p = C.p[n], q = Math.ceil(Math.min(100000, Math.max(0, parseFloat(v) || 0)) / p.s) * p.s, mini = p.n || R.minMarque;
    if (/^(Granulats|Équipement)/.test(marque(p)) && q && q < mini) q = mini;
    if (q) etat.l[n] = q; else delete etat.l[n];
    delete etat.parti;
  }
  function changer(n, sens) {
    var p = C.p[n], m = marque(p), q0 = etat.l[n] || 0, q = q0 + sens * p.s;
    if (sens > 0 && m === "Ciment Dangote" && !noms().some(function (x) { return marque(C.p[x]) === m; })) q = R.minDangote;
    if (/^(Granulats|Équipement)/.test(m) && sens < 0 && q < (p.n || R.minMarque)) q = 0;
    if (C.M.indexOf(m) >= 0 && q > 0 && q < R.minMarque) {
      var autres = noms().reduce(function (s, x) { return s + (x !== n && marque(C.p[x]) === m ? etat.l[x] : 0); }, 0);
      if (autres + q < R.minMarque) q = sens > 0 ? R.minMarque - autres : 0;
    }
    fixer(n, q);
  }
  function calcul() {
    var T = {}, r = { l: [], total: 0, t: 0, fer: 0, devis: false, attendre: false };
    noms().forEach(function (n) { var p = C.p[n]; if (p.c) { T[p.m] = (T[p.m] || 0) + etat.l[n]; r.t += etat.l[n]; } if (/^Fer HA/.test(n)) r.fer += etat.l[n]; });
    /* Même ordre que dans l'appli. */
    Object.keys(C.p).filter(function (n) { return etat.l[n]; }).forEach(function (n) {
      var p = C.p[n], q = etat.l[n], base = p.c ? T[p.m] : q, pu = (p.c && base >= R.seuilGros ? p.g : p.p) || 0;
      if (pu) (p.l || []).forEach(function (x) { if (base >= x[0]) pu = Math.min(pu, x[1]); }); else r.devis = true;
      if (p.x) r.attendre = true;
      r.total += pu * q; r.l.push({ n: n, q: q, pu: pu, p: p });
    });
    var dg = T[C.m.indexOf("Ciment Dangote")] || 0, court = C.M.filter(function (m) { var t = T[C.m.indexOf(m)]; return t && t < R.minMarque; })[0];
    var b = etat.mode === "livraison" ? r.l.filter(function (x) { return x.p.b; }) : [];
    if (b.length) r.stop = { mode: 1, note: b.map(function (x) { return x.n; }).join(" et ") + " : seulement avec votre camion.", b: "Je viens avec mon camion" };
    else if (r.fer && r.fer < R.minFer) r.stop = { fer: 1, note: "Fer à béton : 20 t au total, diamètres au choix. Vous avez " + r.fer + " t, ajoutez " + (R.minFer - r.fer) + " t.", b: "Choisir encore " + (R.minFer - r.fer) + " t de fer" };
    else if (dg && dg < R.minDangote) r.stop = { m: "Ciment Dangote", q: R.minDangote - dg, note: "Ciment Dangote à partir de " + R.minDangote + " t.", b: "Ajouter " + (R.minDangote - dg) + " t de ciment" };
    else if (court) { var man = R.minMarque - T[C.m.indexOf(court)]; r.stop = { m: court, q: man, note: court + " à partir de " + R.minMarque + " t.", b: "Ajouter " + man + " t de ciment" }; }
    return r;
  }

  /* ---------- Affichage ---------- */
  var st = d.createElement("style");
  st.textContent = "#pn{border:0;border-radius:16px;padding:0;width:min(560px,calc(100vw - 16px));max-width:none;max-height:92vh;margin:auto;color:#182416;background:#fff;font-family:inherit;font-size:16px;line-height:1.4}#pn::backdrop{background:rgba(10,20,8,.65)}#pn .tt{position:sticky;top:0;background:#fff;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 16px;border-bottom:1px solid #d3ddcb;z-index:1}#pn h2{margin:0;font-size:22px;color:#24471b;line-height:1.2}#pn .fx{width:46px;height:46px;border-radius:50%;border:0;background:#24471b;color:#fff;font-size:20px;cursor:pointer;flex:none}#pn .cp{padding:4px 16px 18px}#pn .lg{display:grid;grid-template-columns:1fr auto;gap:4px 12px;padding:12px 0;border-bottom:1px solid #d3ddcb;align-items:center}#pn .lg b{font-size:16.5px;line-height:1.25}#pn .lg .m{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}#pn small{display:block;font-size:14px;font-weight:400;color:#4c5a48}#pn .qn{display:flex;align-items:center;gap:6px;font-size:15px}#pn .qn button{width:44px;height:44px;border:1.5px solid #3e732b;border-radius:8px;background:#fff;color:#24471b;font-size:22px;font-weight:700;cursor:pointer;line-height:1}#pn .qn input{width:76px;height:44px;border:1.5px solid #b9c7af;border-radius:8px;text-align:center;font:inherit;font-weight:700;color:inherit;background:#fff;padding:0 2px}#pn .rt{border:0;background:none;color:#b3261e;text-decoration:underline;font:inherit;font-size:15px;min-height:44px;cursor:pointer;padding:0 2px;justify-self:end}#pn .to{display:flex;justify-content:space-between;align-items:baseline;gap:12px;font-weight:800;font-size:17px;padding:14px 0 4px}#pn .to span:last-child{font-size:24px;color:#24471b;white-space:nowrap}#pn .nt{margin:6px 0;font-size:15px;color:#3f4d3a}#pn .nt.al{color:#a3231b;font-weight:700}#pn label{display:block;font-weight:700;font-size:15px;margin:12px 0 0}#pn select{width:100%;min-height:48px;font:inherit;font-weight:400;border:1.5px solid #b9c7af;border-radius:8px;padding:0 10px;margin-top:4px;background:#fff;color:inherit}#pn .cm,#pn .su{display:flex;align-items:center;justify-content:center;width:100%;min-height:54px;border-radius:10px;font:inherit;font-weight:800;font-size:18px;text-decoration:none;cursor:pointer;border:0;margin-top:12px;text-align:center;padding:6px 10px;box-sizing:border-box}#pn .cm{background:#f09a3e;color:#182416}#pn .su{background:#fff;color:#24471b;border:2px solid #3e732b;font-size:16px;min-height:48px}" +
    ".pnb{position:fixed;left:0;right:0;bottom:0;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:12px;background:#fff;border-top:1.5px solid #c9d6c0;box-shadow:0 -2px 12px rgba(0,0,0,.14);padding:8px 14px calc(8px + env(safe-area-inset-bottom));font-size:14.5px;line-height:1.25;color:#4c5a48}.pnb b{display:block;font-size:18px;color:#182416}.pnb a{flex:none;background:#f09a3e;color:#182416;font-weight:800;text-decoration:none;border-radius:8px;padding:13px 14px;font-size:16px}" +
    ".pnt{position:fixed;left:50%;transform:translateX(-50%);bottom:84px;z-index:30;background:#24471b;color:#fff;border-radius:10px;padding:12px 16px;font-size:16px;font-weight:700;width:max-content;max-width:calc(100vw - 32px);box-shadow:0 4px 18px rgba(0,0,0,.3);box-sizing:border-box;text-align:center;pointer-events:none}.pnt[hidden]{display:none}a.dedans{background:#24471b!important;color:#fff!important}@media print{.pnb,.pnt{display:none}}";
  d.head.append(st);
  var D = d.createElement("dialog"); D.id = "pn"; D.setAttribute("aria-label", "Mon panier"); d.body.append(D);
  var toast = d.createElement("div"); toast.className = "pnt"; toast.setAttribute("role", "status"); toast.hidden = true; d.body.append(toast);
  var accueil = d.getElementById("btp"), barre = null;
  if (!d.querySelector(".barre")) { barre = d.createElement("div"); barre.className = "pnb"; barre.innerHTML = '<div></div><a data-vp href="' + APPLI + '"></a>'; d.body.append(barre); d.body.style.paddingBottom = "84px"; }
  function unite(p, q) { return q > 1 ? p.u : p.u.replace(/[sx]$/, ""); }
  function sacs(p, q) { return [].concat(p.k || 50).map(function (k) { return N(q * 1000 / k) + " sacs" + (p.k ? " de " + k + " kg" : ""); }).join(" ou "); }
  function lienAppli() { return APPLI + "?panier=" + encodeURIComponent(Object.keys(C.p).filter(function (n) { return etat.l[n]; }).map(function (n) { return n + "~" + etat.l[n]; }).join("|")) + "&mode=" + etat.mode + "&go=1"; }
  function dessiner() {
    var c = calcul(), h = '<div class="tt"><h2>Mon panier' + (c.l.length ? " (" + c.l.length + ")" : "") + '</h2><button type="button" class="fx" data-a="x" aria-label="Fermer">✕</button></div><div class="cp">';
    if (!c.l.length) h += '<p class="nt" style="font-size:17px;margin:18px 0">Votre panier est vide. Touchez « Ajouter au panier » sur un produit.</p><a class="cm" href="' + (accueil ? "#btp" : "./#btp") + '" data-a="btp">Voir les produits</a>';
    else {
      if (etat.parti) h += '<p class="nt al">Commande déjà envoyée ? Videz le panier avant d\'en préparer une autre.</p>';
      h += c.l.map(function (x) {
        var t = esc(x.n), det = x.pu ? F(x.pu) + (x.p.u === "t" ? " la tonne" : x.p.u === "m" ? " le mètre" : " l'unité") : x.p.i ? esc(x.p.i) : "Prix du jour, confirmé avant paiement";
        return '<div class="lg" data-n="' + t + '"><div><b>' + t + '</b><small>' + det + (x.p.c ? ", " + sacs(x.p, x.q) : "") + '</small></div><div class="m"><b>' + (x.pu ? F(x.pu * x.q) : "À confirmer") + '</b></div><div class="qn"><button type="button" data-a="-" aria-label="Diminuer ' + t + '">−</button><input type="number" inputmode="numeric" min="0" step="' + x.p.s + '" value="' + x.q + '" aria-label="Quantité de ' + t + '"><button type="button" data-a="+" aria-label="Augmenter ' + t + '">+</button><span>' + unite(x.p, x.q) + '</span></div><button type="button" class="rt" data-a="r" aria-label="Retirer ' + t + '">Retirer</button></div>';
      }).join("");
      if (c.t) h += '<label>Livraison du ciment, à part<select><option value="camion">Sans livraison, je viens avec mon camion</option><option value="livraison">Livraison sur chantier (en option) : on en discute</option></select></label>';
      if (c.total) h += '<div class="to"><span>Total estimé' + (c.devis ? "<small>hors articles à confirmer</small>" : "") + "</span><span>" + F(c.total) + "</span></div>";
      h += '<p class="nt">Sans la livraison. ' + (c.attendre || c.devis ? "Nous confirmons le prix et le stock avant tout paiement." : "Vous payez à l'étape suivante.") + "</p>";
      if (c.stop) h += '<p class="nt al">' + esc(c.stop.note) + '</p><button type="button" class="cm" data-a="stop">' + esc(c.stop.b) + "</button>";
      else h += '<a class="cm" data-a="go" href="' + esc(lienAppli()) + '">Commander</a>';
      h += '<button type="button" class="su" data-a="x">Continuer mes achats</button><button type="button" class="rt" data-a="vide">Vider le panier</button>';
    }
    D.innerHTML = h + "</div>"; var s = D.querySelector("select"); if (s) s.value = etat.mode;
    return c;
  }
  /* Le produit et la quantité que porte un bouton. */
  function cible(a) {
    var u; try { u = new URL(a.href); } catch (e) { return null; }
    if (u.href.indexOf(APPLI) !== 0) return null;
    var n = u.searchParams.get("produit") || (u.searchParams.has("t") && DANGOTE[u.searchParams.get("ciment")]);
    return n && C.p.hasOwnProperty(n) ? { n: n, q: +(u.searchParams.get("q") || u.searchParams.get("t")) || 0, mode: u.searchParams.get("mode") } : null;
  }
  function dedans(x) { return !!etat.l[x.n] && (!x.q || etat.l[x.n] === x.q); }
  var BOUTONS = 'a.btn[href^="' + APPLI + '?"]';
  function libelles() {
    [].forEach.call(d.querySelectorAll(BOUTONS), function (a) {
      var x = cible(a); if (!x) return; var o = dedans(x) || (!a.closest("dialog,.calc") && !!etat.l[x.n]), court = !!a.closest("li[data-m]"), t = court ? (o ? "✓" : "🛒") : o ? "Voir le panier" : a.closest(".fiche") && matchMedia("(max-width:560px)").matches ? "Ajouter" : "Ajouter au panier";
      if (a.dataset.et === t) return; a.dataset.et = t; a.classList.toggle("dedans", o); a.textContent = t; a.setAttribute("aria-label", (o ? "Voir le panier : " : "Ajouter au panier : ") + x.n);
    });
    var c = calcul(), k = c.l.length;
    [].forEach.call(d.querySelectorAll("[data-vp]"), function (a) {
      var t = (a.dataset.vp || "Voir le panier") + (k ? " (" + k + ")" : ""), z = a.querySelector("[data-t]") || a; if (z.textContent !== t) z.textContent = t;
    });
    if (barre) barre.firstChild.innerHTML = !k ? "Votre panier est vide" : "<b>" + (c.total ? F(c.total) : "Prix à confirmer") + "</b>" + k + " produit" + (k > 1 ? "s" : "") + (c.devis && c.total ? ", hors articles à confirmer" : "");
  }
  function maj() { garder(); libelles(); if (D.open) dessiner(); }
  function ouvrir() {
    lire(); libelles(); dessiner(); if (D.open) return;
    var f = d.querySelector("dialog[open]"), montrer = function () { if (!D.open) D.showModal(); D.scrollTop = 0; };
    /* Une fiche ouverte se ferme d'abord : nav.js revient alors en arrière dans l'historique. */
    if (f) { f.close(); setTimeout(montrer, 160); } else montrer();
  }
  function aller(id) { if (!accueil) { location.href = "./#" + id; return; } fermer(); setTimeout(function () { d.getElementById(id).scrollIntoView(); }, 160); }
  function fermer() { if (D.open) D.close(); }
  var minut; function dire(t) { (d.querySelector("dialog[open]") || d.body).append(toast); toast.textContent = t; toast.hidden = false; clearTimeout(minut); minut = setTimeout(function () { toast.hidden = true; }, 2600); }
  function ajouter(x) {
    if (x.q) fixer(x.n, x.q);
    if (!x.q || (C.M.indexOf(marque(C.p[x.n])) >= 0 && etat.l[x.n] < R.minMarque)) { if (!etat.l[x.n] || x.q) { delete etat.l[x.n]; changer(x.n, 1); } }
    if (C.p[x.n].c && x.mode) etat.mode = x.mode === "livraison" ? "livraison" : "camion";
  }
  /* Un calculateur ajoute toute sa liste d'un coup : { nom: quantité }. */
  window.PANIER = { ouvrir: ouvrir, ajouterListe: function (l, mode) { lire(); Object.keys(l).forEach(function (n) { if (C.p.hasOwnProperty(n) && l[n] > 0) fixer(n, l[n]); }); if (mode) etat.mode = mode; maj(); ouvrir(); }, etat: function () { return { l: etat.l, c: calcul(), lien: lienAppli() }; }, libelles: libelles };

  d.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return;
    var v = e.target.closest("[data-vp]"); if (v) { e.preventDefault(); ouvrir(); return; }
    var a = e.target.closest('a[href^="' + APPLI + '?"]'); if (!a || D.contains(a)) return;
    var x = cible(a); if (!x) return; e.preventDefault(); lire();
    var texte = !a.classList.contains("btn");
    if (a.classList.contains("dedans")) { ouvrir(); return; }
    ajouter(x); maj(); if (texte) { ouvrir(); return; }
    dire("✓ " + x.n + " : " + N(etat.l[x.n]) + " " + unite(C.p[x.n], etat.l[x.n]));
  });
  /* Le choix d'une quantité dans une fiche change le lien : on remet le bon mot sur le bouton. */
  d.addEventListener("click", function (e) { if (!e.target.closest("[data-vp],#pn")) setTimeout(libelles, 0); });
  ["input", "change"].forEach(function (t) { d.addEventListener(t, function (e) { if (!D.contains(e.target)) setTimeout(libelles, 0); }); });
  D.addEventListener("click", function (e) {
    if (e.target === D) { fermer(); return; }
    var b = e.target.closest("[data-a]"); if (!b) return; var k = b.dataset.a, l = b.closest(".lg"), n = l && l.dataset.n;
    if (k === "x") { fermer(); return; }
    if (k === "btp") { e.preventDefault(); aller("btp"); return; }
    if (k === "go") { etat.parti = Date.now(); garder(); return; }
    if (k === "vide") { etat.l = {}; delete etat.parti; }
    else if (k === "r") fixer(n, 0);
    else if (k === "+" || k === "-") changer(n, k === "+" ? 1 : -1);
    else if (k === "stop") {
      var s = calcul().stop;
      if (s.mode) etat.mode = "camion";
      else if (s.fer) { aller("fer"); return; }
      else { var g = noms().filter(function (x) { return marque(C.p[x]) === s.m; }).sort(function (x, y) { return etat.l[y] - etat.l[x]; })[0]; fixer(g, etat.l[g] + s.q); }
    }
    maj();
    if (n) { var z = [].filter.call(D.querySelectorAll(".lg"), function (x) { return x.dataset.n === n; })[0]; z = z && z.querySelector('[data-a="' + k + '"]'); if (z) z.focus(); }
  });
  D.addEventListener("change", function (e) { if (e.target.tagName === "SELECT") etat.mode = e.target.value; else fixer(e.target.closest(".lg").dataset.n, e.target.value); maj(); });
  addEventListener("storage", function (e) { if (e.key === CLE) { lire(); libelles(); if (D.open) dessiner(); } });
  addEventListener("pageshow", function () { lire(); libelles(); if (D.open) dessiner(); });
  lire();
  if (/[?&]panier=vide\b/.test(location.search)) { etat.l = {}; delete etat.parti; garder(); try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) {} }
  libelles();
  if (/[?&]panier=voir\b/.test(location.search)) ouvrir();
})();
