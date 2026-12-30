/* Devis VRAICHAN en PDF, fabriqué dans le téléphone du client (aucun service extérieur, gratuit).
   Même fichier dans vraichan-site/js et vraichan-app/docs : changer les deux ensemble.
   DevisPDF.telecharger({ref, date, type, nom, tel, mail, lieu, lignes:[[produit, texte]], details:[texte]}) */
(function () {
  var L = 595, H = 842, M = 42, toile = null;
  var SPE = { "\u20ac": 128, "\u201a": 130, "\u2026": 133, "\u0152": 140, "\u2018": 145, "\u2019": 146, "\u201c": 147, "\u201d": 148, "\u2022": 149, "\u2013": 150, "\u2014": 151, "\u0153": 156, "\u0178": 159 };
  function net(s) { return String(s == null ? "" : s).replace(/[\u00a0\u202f\u2009\t]/g, " ").replace(/\u2212/g, "-").replace(/[^\n\x20-\x7e\u00a1-\u00ff\u20ac\u201a\u2026\u0152\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u0153\u0178]/g, "").trim(); }
  function code(s) {
    var r = "";
    for (var i = 0; i < s.length; i++) { var c = SPE[s[i]] || s.charCodeAt(i); r += c === 40 || c === 41 || c === 92 ? "\\" + String.fromCharCode(c) : String.fromCharCode(c); }
    return r;
  }
  function large(s, t, gras) {
    try { toile = toile || document.createElement("canvas").getContext("2d"); toile.font = (gras ? "bold " : "") + "100px Helvetica, Arial, sans-serif"; return toile.measureText(s).width * t / 100 * 1.02; }
    catch (e) { return s.length * t * 0.56; }
  }
  function couper(s, t, gras, max) {
    var out = [];
    net(s).split("\n").forEach(function (p) {
      var l = "";
      p.split(/ +/).forEach(function (m) {
        while (large(m, t, gras) > max) { var k = m.length - 1; while (k > 1 && large(m.slice(0, k), t, gras) > max) k--; if (l) { out.push(l); l = ""; } out.push(m.slice(0, k)); m = m.slice(k); }
        if (l && large(l + " " + m, t, gras) > max) { out.push(l); l = m; } else l = l ? l + " " + m : m;
      });
      out.push(l);
    });
    return out;
  }
  function octets(d, logo) {
    var pages = [], f, y, chiffre = (d.lignes || []).concat((d.details || []).map(function (x) { return ["", x]; })).some(function (l) { return /total/i.test(l.join(" ")) && /\d F/.test(net(l.join(" "))); });
    function txt(s, x, yy, t, o) { o = o || {}; s = net(s); if (o.d) x -= large(s, t, o.g); f.push((o.c || "0.114 0.145 0.129") + " rg BT /F" + (o.g ? 2 : 1) + " " + t + " Tf " + x.toFixed(1) + " " + yy.toFixed(1) + " Td (" + code(s) + ") Tj ET"); }
    function rect(x, yy, w, h, c) { f.push(c + " rg " + x + " " + yy.toFixed(1) + " " + w + " " + h.toFixed(1) + " re f"); }
    function page() {
      f = []; pages.push(f);
      rect(0, H - 96, L, 96, "0.243 0.451 0.169");
      if (logo) { var h = 62, w = h * logo.l / logo.h; rect(M, H - 82, w + 12, h + 6, "1 1 1"); f.push("q " + w.toFixed(1) + " 0 0 " + h + " " + (M + 6) + " " + (H - 79) + " cm /Im1 Do Q"); }
      var x = logo ? M + 62 * logo.l / logo.h + 28 : M;
      txt("VRAICHAN SARL", x, H - 46, 20, { g: 1, c: "1 1 1" });
      txt("Matériaux de construction, Abidjan", x, H - 64, 10.5, { c: "1 1 1" });
      f.push("0.243 0.451 0.169 RG 1 w " + M + " 62 m " + (L - M) + " 62 l S");
      txt("VRAICHAN SARL, Cocody, Abidjan, Côte d'Ivoire. RCCM CI-ABJ-03-2025-B13-10490. NCC 2506246 S", M, 48, 8.5, { c: "0.36 0.4 0.38" });
      txt("WhatsApp 05 64 16 04 29 / 07 58 86 68 86. Fixe 27 22 49 82 31. contact@vraichan.com. vraichan.com", M, 36, 8.5, { c: "0.36 0.4 0.38" });
      y = H - 126;
    }
    function place(h) { if (y - h < 78) page(); }
    page();
    txt((chiffre ? "DEVIS ESTIMATIF N° " : "DEMANDE DE DEVIS N° ") + d.ref, M, y, 16, { g: 1, c: "0.141 0.278 0.106" }); y -= 24;
    [["Date", d.date], ["Objet", d.type], ["Client", d.nom], ["WhatsApp", d.tel], ["E-mail", d.mail], ["Lieu", d.lieu]].forEach(function (l) {
      if (!l[1]) return;
      couper(l[1], 11, 0, L - 2 * M - 74).forEach(function (s, i) { place(16); if (!i) txt(l[0], M, y, 11, { g: 1 }); txt(s, M + 74, y, 11); y -= 16; });
    });
    y -= 8;
    function tableau(titre, lignes) {
      if (!lignes.length) return;
      place(48); rect(M, y - 7, L - 2 * M, 22, "0.906 0.949 0.918"); txt(titre, M + 8, y, 11, { g: 1 }); y -= 24;
      lignes.forEach(function (l) {
        var seul = l.length < 2 || !l[1], tot = /^total/i.test(l[0]), a = couper(l[0], 11, tot, seul ? L - 2 * M - 16 : 205), b = seul ? [] : couper(l[1], 11, tot, L - 2 * M - 16 - 220), n = Math.max(a.length, b.length);
        place(n * 15 + 10);
        for (var i = 0; i < n; i++) { if (a[i]) txt(a[i], M + 8, y, 11, { g: tot }); if (b[i]) txt(b[i], L - M - 8, y, 11, { d: 1, g: tot }); y -= 15; }
        f.push("0.882 0.902 0.89 RG 0.7 w " + M + " " + (y + 6).toFixed(1) + " m " + (L - M) + " " + (y + 6).toFixed(1) + " l S"); y -= 8;
      });
      y -= 6;
    }
    tableau("Produits, quantités et prix", d.lignes || []);
    tableau("Détails", (d.details || []).map(function (x) { return [x]; }));
    /* Commande de l'appli sans article à confirmer : le client peut payer tout de suite (30/12/2026). */
    var payable = chiffre && /^Commande mat/.test(d.type || "") && !/confirmer/i.test((d.lignes || []).join(" ") + (d.details || []).join(" "));
    var note = couper(payable ? "Prix affichés en ligne à la date ci-dessus. Vous pouvez payer dès maintenant ; enlèvement ou livraison après réception de l'argent sur notre compte. Ce document n'est pas une facture." : chiffre ? "Prix affichés en ligne à la date ci-dessus. VRAICHAN confirme le prix du jour, la disponibilité et la livraison avant votre paiement. Ce document n'est pas une facture." : "VRAICHAN vous répond avec le prix du jour et la disponibilité. Ne payez rien avant notre réponse. Ce document n'est pas une facture.", 10.5, 0, L - 2 * M - 24);
    place(note.length * 14 + 20); rect(M, y - note.length * 14 + 2, L - 2 * M, note.length * 14 + 14, "1 0.969 0.925");
    note.forEach(function (s) { txt(s, M + 12, y, 10.5); y -= 14; });
    /* Assemblage du fichier */
    var o = [], n = pages.length, im = logo ? 5 + 2 * n : 0;
    o[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    o[2] = "<< /Type /Pages /Count " + n + " /Kids [" + pages.map(function (p, i) { return (5 + 2 * i) + " 0 R"; }).join(" ") + "] >>";
    o[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
    o[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
    pages.forEach(function (p, i) {
      var c = p.join("\n");
      o[5 + 2 * i] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + L + " " + H + "] /Contents " + (6 + 2 * i) + " 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >>" + (im ? " /XObject << /Im1 " + im + " 0 R >>" : "") + " >> >>";
      o[6 + 2 * i] = "<< /Length " + c.length + " >>\nstream\n" + c + "\nendstream";
    });
    if (im) o[im] = "<< /Type /XObject /Subtype /Image /Width " + logo.l + " /Height " + logo.h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + logo.b.length + " >>\nstream\n" + logo.b + "\nendstream";
    var s = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n", pos = [];
    for (var i = 1; i < o.length; i++) { pos[i] = s.length; s += i + " 0 obj\n" + o[i] + "\nendobj\n"; }
    var x = s.length;
    s += "xref\n0 " + o.length + "\n0000000000 65535 f \n" + pos.slice(1).map(function (p) { return ("000000000" + p).slice(-10) + " 00000 n \n"; }).join("") + "trailer\n<< /Size " + o.length + " /Root 1 0 R >>\nstartxref\n" + x + "\n%%EOF";
    var b = new Uint8Array(s.length); for (i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255;
    return b;
  }
  function logoJpeg(src) {
    return new Promise(function (ok) {
      if (!src) return ok(null);
      var i = new Image(), fin = setTimeout(function () { ok(null); }, 4000);
      i.onerror = function () { clearTimeout(fin); ok(null); };
      i.onload = function () { clearTimeout(fin); try { var c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight; var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0); ok({ l: c.width, h: c.height, b: atob(c.toDataURL("image/jpeg", 0.9).split(",")[1]) }); } catch (e) { ok(null); } };
      i.src = src;
    });
  }
  window.DevisPDF = {
    octets: octets,
    /* Dans l'appli ou dans le navigateur de Facebook, un téléchargement direct ne marche pas : on ouvre la page du devis. */
    direct: !/VRAICHAN-Appli|FBAN|FBAV|Instagram|; wv\)/.test(navigator.userAgent) && location.protocol.indexOf("http") === 0,
    telecharger: function (d, logo) {
      return logoJpeg(logo).then(function (j) {
        var u = URL.createObjectURL(new Blob([octets(d, j)], { type: "application/pdf" })), a = document.createElement("a");
        a.href = u; a.download = "Devis-VRAICHAN-" + d.ref + ".pdf"; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
      });
    }
  };
})();
