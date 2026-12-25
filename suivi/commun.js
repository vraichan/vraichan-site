/* Outils communs aux pages du suivi VRAICHAN */
(function () {
  var C = window.SUIVI;
  var S = window.Suivi = {};
  S.$ = function (id) { return document.getElementById(id); };
  S.montrer = function (id, oui) { S.$(id).classList.toggle("cache", !oui); };
  S.jeton = function () { var m = /^#?([0-9a-f]{32})$/.exec(location.hash); return m ? m[1] : ""; };
  S.heure = function (s) { return s ? new Date(s).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ") : ""; };
  S.duree = function (s) {
    if (s < 45) return "à l'instant";
    if (s < 3600) return "il y a " + Math.max(1, Math.round(s / 60)) + " min";
    return "il y a " + Math.floor(s / 3600) + " h " + ("0" + Math.floor(s % 3600 / 60)).slice(-2);
  };
  S.km = function (a, b, c, d) {      // distance à vol d'oiseau
    var r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2);
    return 12742 * Math.asin(Math.sqrt(x * x + Math.cos(a * r) * Math.cos(c * r) * y * y));
  };
  S.tel = function (t) {              // 07 58 86 68 86 -> 2250758866886
    var n = String(t || "").replace(/\D/g, "").replace(/^00/, "");
    return n.length === 10 ? "225" + n : n;
  };
  S.wa = function (tel, texte) { return "https://wa.me/" + S.tel(tel) + "?text=" + encodeURIComponent(texte); };
  S.lien = function (jeton) { return C.PAGE + "#" + jeton; };
  S.lienChauffeur = function (jeton) { return C.PAGE + "chauffeur.html#" + jeton; };
  S.texteDepart = function (l) {
    return "Bonjour " + l.client_nom + ", votre livraison VRAICHAN " + l.reference + " vient de partir" + (l.camion ? " (camion " + l.camion + ")" : "") +
      ".\nSuivez le camion en direct : " + S.lien(l.jeton_client) + "\nVRAICHAN SARL, contact@vraichan.com";
  };
  // Appel d'une fonction de la base. Erreur réseau : e.reseau = true, on peut réessayer.
  S.appel = function (nom, corps, delai) {
    var stop = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (stop) stop.abort(); }, delai || 15000);
    return fetch(C.URL + "/rest/v1/rpc/" + nom, {
      method: "POST", cache: "no-store", signal: stop ? stop.signal : undefined,
      headers: { "Content-Type": "application/json", apikey: C.CLE }, body: JSON.stringify(corps)
    }).then(function (r) {
      return r.text().then(function (x) {
        clearTimeout(t);
        var d = null; try { d = x ? JSON.parse(x) : null; } catch (e) {}
        if (!r.ok) {
          var e = new Error(d && d.message || "Service indisponible"); e.code = d && d.code; e.reseau = r.status >= 500 || r.status === 429;
          if (e.code === "PGRST202") e.message = "Le suivi n'est pas encore ouvert.";
          throw e;
        }
        return d;
      });
    }, function () { clearTimeout(t); var e = new Error("Pas de réseau"); e.reseau = true; throw e; });
  };
})();
