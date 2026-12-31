/* Programmes de construction (demande du gérant, 30/12/2026) : commerces, écoles, cités, immeubles, constructions modernes.
   Photos : Pexels, « photo d'inspiration », jamais une réalisation de VRAICHAN. Chaque lundi, deux nouvelles photos par programme ; un cycle dure trois semaines.
   Pour ajouter des photos : mettre leur numéro Pexels dans « ph » (toujours un nombre pair). Quantités : mêmes ratios que villa.html. Prix : js/catalogue.js. */
(function () {
  var d = document, W = window;
  /* Forme d'un bâtiment : s = m² au sol, n = niveaux, l = mètres de murs par niveau, h = hauteur des murs, t = toit (« d » dalle, « t » tôle), g = grandes portées (poutres en plus), x = nombre de bâtiments. */
  var P = [
    { id: "commerces", e: "🏬", nom: "Commerces et bureaux", mot: "Boutiques, magasins, bureaux", ph: [[38804860, "Immeuble de bureaux"], [16133567, "Centre commercial"], [16133566, "Galerie commerciale"], [5864155, "Magasin d'exposition, de nuit"], [15175963, "Bureaux, façade vitrée"], [20507715, "Entrepôt et garage"]],
      tailles: [["10 boutiques en rangée", { s: 200, n: 1, l: 110, h: 3.2, t: "d", g: 1 }], ["20 boutiques, rez-de-chaussée et étage", { s: 200, n: 2, l: 110, h: 3.2, t: "d", g: 1 }], ["Magasin de 300 m²", { s: 300, n: 1, l: 85, h: 4, t: "d", g: 1 }], ["Bureaux de 600 m², deux étages", { s: 200, n: 3, l: 105, h: 3, t: "d", g: 1 }]] },
    { id: "ecoles", e: "🏫", nom: "Écoles", mot: "Primaire, collège, lycée", ph: [[35266859, "École à arcades, sous les palmiers"], [36615269, "École en verre et en brique"], [31220284, "École à étages, autour d'une cour"], [37137233, "École moderne et sa cour"], [30546821, "Bâtiment scolaire à deux étages"], [41089579, "Établissement en brique"]],
      tailles: [["6 classes, un niveau", { s: 486, n: 1, l: 157, h: 3.2, t: "t", g: 1 }], ["12 classes, rez-de-chaussée et étage", { s: 486, n: 2, l: 157, h: 3.2, t: "t", g: 1 }], ["18 classes, deux étages", { s: 486, n: 3, l: 157, h: 3.2, t: "t", g: 1 }]] },
    { id: "cites", e: "🏘️", nom: "Cités et lotissements", mot: "Plusieurs maisons d'un coup", ph: [[1322210, "Lotissement aux toits rouges"], [34432716, "Résidence basse, au Nigeria"], [32170345, "Cité vue du ciel"], [10628470, "Maisons en rangée"], [7028105, "Maisons mitoyennes"], [15409440, "Maisons à étages en rangée"]],
      tailles: [["10 maisons de 80 m²", { s: 80, n: 1, l: 68, h: 3, t: "t", x: 10 }], ["20 maisons de 80 m²", { s: 80, n: 1, l: 68, h: 3, t: "t", x: 20 }], ["40 maisons de 80 m²", { s: 80, n: 1, l: 68, h: 3, t: "t", x: 40 }]] },
    { id: "immeubles", e: "🏢", nom: "Immeubles", mot: "Appartements à louer ou à vendre", ph: [[36110470, "Immeuble à balcons"], [19366883, "Immeuble bas, au soleil"], [31656143, "Résidence récente"], [33278509, "Façade claire et balcons"], [11631278, "Balcons et grandes fenêtres"], [37590558, "Résidence contemporaine"]],
      tailles: [["6 appartements, deux étages", { s: 220, n: 3, l: 172, h: 3, t: "d" }], ["8 appartements, trois étages", { s: 220, n: 4, l: 172, h: 3, t: "d" }], ["10 appartements, quatre étages", { s: 220, n: 5, l: 172, h: 3, t: "d" }]] },
    { id: "modernes", e: "🏡", nom: "Constructions modernes", mot: "Toit plat, grandes ouvertures", ph: [[3665354, "Maison blanche à toit plat"], [41748422, "Maison en pierre et jardin"], [28962898, "Villa et palmiers"], [40808285, "Villa aux lignes droites"], [13752348, "Villa éclairée, le soir"], [41389830, "Façade en bois et en verre"]],
      tailles: [["Villa de 180 m², un étage", { s: 90, n: 2, l: 83, h: 3, t: "d" }], ["Villa de 300 m², un étage", { s: 150, n: 2, l: 125, h: 3, t: "d" }], ["Villa de 450 m², deux étages", { s: 150, n: 3, l: 125, h: 3, t: "d" }]] }
  ];
  /* Numéro de semaine : change le lundi à 0 h, heure d'Abidjan. */
  function semaine(t) { return Math.floor((Math.floor((t || Date.now()) / 864e5) + 3) / 7); }
  function photos(p, t) { var n = p.ph.length / 2, k = semaine(t) % n * 2; return p.ph.slice(k).concat(p.ph.slice(0, k)); }
  function url(id, w, h) { return "https://images.pexels.com/photos/ID/pexels-photo-ID.jpeg?auto=compress&cs=tinysrgb&w=".replace(/ID/g, id) + w + "&h=" + h + "&fit=crop"; }

  /* Mêmes ratios que villa.html ; à partir de trois niveaux, fondations, poteaux et poutres plus forts. Hourdis : 8 au m² de dalle. */
  function qte(b) {
    var lw = b.l * b.n, sur = b.s * b.n, haut = b.n > 2, mur = lw * b.h * .85, x = b.x || 1,
      bf = b.l * .5 * .25 * (haut ? b.n * .65 : 1), lon = b.l * .15 * .25, cha = lw * .15 * .2, pot = haut ? sur / 14 * .075 * b.h : sur / 11 * .04 * b.h, 
      ds = (b.n - 1) * b.s + (b.t === "d" ? b.s : 0), pou = haut ? sur * .02 : b.g ? ds * .02 : 0, bet = (bf + lon + cha + pot + pou + b.s * .1 + ds * .12) * 1.05, mor = (mur * .02 + sur * .04) * 1.05, end = mur * 2 * .015 * 1.05;
    return { sur: sur * x, c42: bet * .35 * x, c32: (mor * .3 + end * .35) * x, fer: (bf * 50 + (lon + cha + pot + pou) * 110 + b.s * .1 * 25 + ds * 13) * 1.05 / 1000 * x,
      sab: (bet * .45 + (mor + end) * 1.1) * 1.5 * x, gra: bet * .8 * 1.5 * x, agg: mur * 12.5 * 1.05 * x, hou: ds * 8 * 1.03 * x, pei: (mur * 2 + sur) * .35 / 30 * x };
  }
  /* Quantités arrondies comme dans le panier : ciment et fer par 5 t, sable et gravier par 10 t, agglos et hourdis par 1 000. */
  function liste(b) {
    var q = qte(b), up = function (v, s) { return Math.ceil(v / s - 1e-9) * s; }, L = [], f = up(q.fer, 5), n;
    L.push(["Ciment Dangote CEM II 42.5N", up(q.c42, 5), "Ciment 42.5, pour le béton"], ["Ciment Dangote CEM II 32.5R", up(q.c32, 5), "Ciment 32.5, pour les murs et enduits"]);
    n = L[0][1] + L[1][1]; if (n < 25) L[0][1] += 25 - n;
    if (f >= 20) { var a = up(f * .3, 5), c = up(f * .3, 5); L.push(["Fer HA 8", a, "Fer HA 8"], ["Fer HA 10", c, "Fer HA 10"], ["Fer HA 12", f - a - c, "Fer HA 12"]); }
    L.push(["Sable concassé 0/5 (départ carrière)", Math.max(20, up(q.sab, 10)), "Sable 0/5"], ["Gravier 5/15 (départ carrière)", Math.max(20, up(q.gra, 10)), "Gravier 5/15"], ["Agglo 15 creux", up(q.agg, 1000), "Agglos de 15 creux"]);
    if (q.hou) L.push(["Hourdis 16", up(q.hou, 1000), "Hourdis de 16, pour les dalles"]);
    L.push(["LogiEco blanc 30 kg", Math.ceil(q.pei), "Peinture, seau de 30 kg"]);
    /* Fer : vendu dès 20 t. En dessous, il compte dans le total, mais ne va pas dans le panier. */
    if (f < 20) f = Math.ceil(q.fer * 2) / 2;
    return { q: q, l: L, court: f < 20 ? f : 0 };
  }
  function prix(L) {
    var C = W.VRCAT.p, t = L.reduce(function (s, x) { return s + (C[x[0]].c ? x[1] : 0); }, 0);
    return L.map(function (x) { var p = C[x[0]], pu = p.c && t >= W.VRCAT.R.seuilGros ? p.g : p.p; (p.l || []).forEach(function (y) { if ((p.c ? t : x[1]) >= y[0]) pu = Math.min(pu, y[1]); }); return pu * x[1]; });
  }
  W.PROG = { P: P, semaine: semaine, photos: photos, url: url, qte: qte, liste: liste, prix: prix };

  /* Photos de la semaine : <img data-prog="ecoles" data-n="0" data-l="700" data-h="525">. Sans JavaScript, la photo de la page reste. */
  [].forEach.call(d.querySelectorAll("img[data-prog]"), function (i) {
    var p = P.filter(function (x) { return x.id === i.dataset.prog; })[0]; if (!p) return;
    var f = photos(p)[+i.dataset.n || 0]; i.src = url(f[0], i.dataset.l || 700, i.dataset.h || 525); if (i.alt) i.alt = f[1] + ", photo d'inspiration";
  });
})();
