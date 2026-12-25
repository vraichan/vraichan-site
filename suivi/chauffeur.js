/* Page du chauffeur. Dans l'appli Android « VRAICHAN Chauffeur », window.VraichanGPS partage la position écran éteint.
   Dans un navigateur, la page doit rester ouverte, écran allumé. */
(function () {
  var C = window.SUIVI, S = window.Suivi, $ = S.$, G = window.VraichanGPS || null;
  var jeton = S.jeton(), l = null, veille = null, montre = null, file = [], envoiEnCours = false, dernierEnvoi = 0, dernierPoint = null, essais = 0, minuteur;
  var CLE_FILE = "vraichan_file_" + jeton;
  $("appel").href = "tel:" + C.FIXE;

  function erreur(t) { $("erreur").textContent = t || ""; S.montrer("erreur", !!t); }
  function dire(t, x) { $("titre").textContent = t; $("texte").textContent = x || ""; }

  function afficher() {
    var d = $("infos"); d.textContent = "";
    [["Commande", l.reference], ["Client", l.client_nom], ["Téléphone", l.client_tel], ["Chargement", l.chargement], ["Destination", l.destination], ["Camion", l.camion]].forEach(function (x) {
      if (!x[1]) return;
      var t = document.createElement("dt"), v = document.createElement("dd"); t.textContent = x[0];
      if (x[0] === "Téléphone") { var a = document.createElement("a"); a.href = "tel:+" + S.tel(x[1]); a.textContent = x[1]; v.appendChild(a); } else v.textContent = x[1];
      d.append(t, v);
    });
    S.montrer("v-infos", true);
    var geo = l.dest_lat != null && l.dest_lng != null;
    S.montrer("route", geo && l.statut !== "livree");
    if (geo) $("route").href = "https://www.google.com/maps/dir/?api=1&destination=" + l.dest_lat + "," + l.dest_lng;
    var route = l.statut === "en_route";
    S.montrer("v-depart", l.statut === "prevue"); S.montrer("v-route", route); S.montrer("etat", route);
    if (l.statut === "prevue") {
      dire("Bonjour " + l.chauffeur_nom.split(" ")[0], "Appuyez sur le bouton quand le camion part.");
      if (!G && /Android/.test(navigator.userAgent)) {
        S.montrer("dans-appli", true);
        $("dans-appli").href = "intent://livraison/" + jeton + "#Intent;scheme=vraichanchauffeur;package=com.vraichan.chauffeur;end";
      }
    }
    if (route) {
      dire(l.en_pause ? "Partage en pause" : "En route", l.en_pause ? "Le client ne voit plus votre position." : "Le client suit le camion. Départ à " + S.heure(l.parti_le) + ".");
      $("pause").textContent = l.en_pause ? "Reprendre le partage" : "Faire une pause";
      var tel = S.tel(l.client_tel);
      $("prevenir").href = "https://wa.me/" + tel + "?text=" + encodeURIComponent(S.texteDepart(l));
      $("conseil").textContent = G ? "Vous pouvez éteindre l'écran ou ouvrir une autre appli : le partage continue. Une notification VRAICHAN reste affichée pendant tout le trajet."
        : "Gardez cette page ouverte et l'écran allumé. Si l'écran s'éteint, le partage s'arrête jusqu'à votre retour sur la page.";
      S.montrer("batterie", !!(G && G.batterieLimitee()));
    }
    S.montrer("v-lien", !!G && (l.statut === "livree" || l.statut === "annulee" || l.statut === "expiree"));    // prochaine livraison
    if (l.statut === "livree") dire("Livraison terminée", "Merci. Votre position n'est plus partagée et elle a été effacée.");
    if (l.statut === "annulee") dire("Livraison annulée", "Appelez VRAICHAN avant de partir.");
    if (l.statut === "expiree") dire("Partage terminé", "Le temps prévu est dépassé, votre position n'est plus partagée. Appelez VRAICHAN.");
  }

  function charger() {
    S.appel("suivi_chauffeur_voir", { p_jeton: jeton }).then(function (d) {
      essais = 0;
      if (!d) { dire("Lien inconnu", "Vérifiez le lien reçu, ou appelez VRAICHAN."); if (G) G.arreter(jeton); return; }
      l = d; erreur(); afficher();
      if (l.statut === "en_route") partager(!l.en_pause); else arreter();
    }, function (e) {
      if (!l) dire(e.reseau ? "Pas de réseau pour l'instant" : e.message, e.reseau ? "Nouvel essai dans quelques secondes." : "");
      if (e.reseau) setTimeout(charger, Math.min(5000 * ++essais, 30000));
    });
  }

  // ---------- Départ : la position d'abord, pour ne pas annoncer un départ sans suivi ----------
  $("accord").onchange = function () { $("partir").disabled = !this.checked; };
  function autoriser(suite) {
    if (G) { window.surAutorisation = suite; G.autoriser(); return; }
    if (!navigator.geolocation) return suite(false);
    navigator.geolocation.getCurrentPosition(function (p) { suite(true, p); }, function (e) { suite(e.code !== 1); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
  }
  $("partir").onclick = function () {
    var b = this; b.disabled = true; b.textContent = "Recherche de votre position…"; erreur();
    autoriser(function (ok, p) {
      function rendre() { b.disabled = false; b.textContent = "Je démarre la livraison"; }
      if (!ok) { rendre(); erreur("Le téléphone refuse de donner la position. Activez la localisation et autorisez la position précise pour " + (G ? "l'appli Chauffeur" : "cette page") + ", puis réessayez."); return; }
      S.appel("suivi_demarrer", { p_jeton: jeton, p_accord: true }).then(function (d) {
        rendre(); l = d; afficher(); partager(true); if (p) ajouter(p);
        signalerDepart(0);
      }, function (e) { rendre(); erreur(e.reseau ? "Pas de réseau : le départ n'est pas encore enregistré. Réessayez dans un instant." : e.message); });
    });
  };
  // Notification automatique du client, s'il l'a demandée. Sans réponse, le bouton WhatsApp reste là.
  function signalerDepart(n) {
    if (!C.VAPID_PUBLIQUE) return;
    fetch(C.URL + "/functions/v1/suivi-depart", { method: "POST", headers: { "Content-Type": "application/json", apikey: C.CLE }, body: JSON.stringify({ jeton: jeton }) })
      .catch(function () { if (n < 3) setTimeout(function () { signalerDepart(n + 1); }, 10000); });
  }

  $("pause").onclick = function () {
    var p = !l.en_pause;
    if (p) partager(false);                                // on coupe tout de suite, même sans réseau
    S.appel("suivi_pause", { p_jeton: jeton, p_pause: p }).then(function (r) {
      if (r === "fini") return charger();
      l.en_pause = p; erreur(); afficher(); partager(!p);
    }, function () { if (p) { l.en_pause = true; afficher(); erreur("Votre position n'est plus envoyée. Le client verra la pause quand le réseau reviendra."); } else erreur("Pas de réseau. Réessayez dans un instant."); });
  };
  var sur = 0;
  $("livrer").onclick = function () {
    var b = this;
    if (Date.now() - sur > 6000) { sur = Date.now(); b.textContent = "Appuyez encore pour confirmer"; setTimeout(function () { b.textContent = "Livraison terminée"; }, 6000); return; }
    b.disabled = true;
    S.appel("suivi_livrer", { p_jeton: jeton }).then(function () { b.disabled = false; l.statut = "livree"; erreur(); arreter(); afficher(); },
      function (e) { b.disabled = false; erreur(e.reseau ? "Pas de réseau : la fin n'est pas encore enregistrée. Réessayez dans un instant." : e.message); });
  };
  $("batterie").onclick = function () { G.reglerBatterie(); };

  // ---------- Partage de la position ----------
  function partager(oui) {
    if (G) { if (oui) G.demarrer(C.URL, C.CLE, jeton, l.reference); else G.arreter(jeton); etatEnvoi(); return; }
    if (oui && montre === null) {
      try { file = JSON.parse(localStorage.getItem(CLE_FILE)) || []; } catch (e) { file = []; }
      montre = navigator.geolocation.watchPosition(ajouter, function (e) { if (e.code === 1) erreur("La localisation est coupée. Autorisez-la dans les réglages du téléphone."); }, { enableHighAccuracy: true, maximumAge: 5000 });
      ecranAllume(); envoyer();
    } else if (!oui && montre !== null) { navigator.geolocation.clearWatch(montre); montre = null; clearTimeout(minuteur); if (veille) { veille.release(); veille = null; } }
    etatEnvoi();
  }
  function arreter() { if (l && (G || montre !== null)) partager(false); try { localStorage.removeItem(CLE_FILE); } catch (e) {} file = []; }
  function ajouter(p) {
    var c = p.coords, t = Date.now(), d = dernierPoint;
    // Un point toutes les 15 s au plus, seulement si le camion a bougé de 25 m, ou une fois par minute à l'arrêt.
    if (d && (t - d.t < 15000 || (t - d.t < 60000 && S.km(d.lat, d.lng, c.latitude, c.longitude) < .025))) return;
    dernierPoint = { t: t, lat: c.latitude, lng: c.longitude };
    file.push({ t: t, lat: +c.latitude.toFixed(6), lng: +c.longitude.toFixed(6), p: Math.round(c.accuracy || 0) });
    if (file.length > 2000) file.shift();
    try { localStorage.setItem(CLE_FILE, JSON.stringify(file)); } catch (e) {}
    envoyer();
  }
  function envoyer() {
    clearTimeout(minuteur);
    if (envoiEnCours || montre === null) return;
    if (!file.length) { etatEnvoi(); return; }
    envoiEnCours = true;
    var lot = file.slice(0, 200), t = Date.now();
    S.appel("suivi_positions", { p_jeton: jeton, p_points: lot.map(function (x) { return { age: Math.max(0, (t - x.t) / 1000), lat: x.lat, lng: x.lng, p: x.p }; }) }).then(function (r) {
      envoiEnCours = false; essais = 0;
      file = file.slice(lot.length); try { localStorage.setItem(CLE_FILE, JSON.stringify(file)); } catch (e) {}
      if (r === "en_route") { dernierEnvoi = Date.now(); if (file.length) envoyer(); } else charger();
      etatEnvoi();
    }, function () { envoiEnCours = false; minuteur = setTimeout(envoyer, Math.min(5000 * ++essais, 60000)); etatEnvoi(); });
  }
  function etatEnvoi() {
    if (!l || l.statut !== "en_route") return;
    var e = { actif: montre !== null, attente: file.length, dernier: dernierEnvoi };
    if (G) try { e = JSON.parse(G.etat()); } catch (x) {}
    var age = e.dernier ? (Date.now() - e.dernier) / 1000 : null;
    if (e.fini) return charger();
    $("point").className = l.en_pause || !e.actif ? "" : e.attente > 3 || (age || 0) > 180 ? "lent" : "vif";
    $("envoi").textContent = l.en_pause ? "Position non partagée" : !e.actif ? "Partage arrêté, touchez « Reprendre »" : age == null ? "Recherche du signal GPS…" : "Position envoyée " + S.duree(age) +
      (e.attente > 3 ? ", " + e.attente + " en attente de réseau" : "");
    if (G && !e.actif && !l.en_pause && !document.hidden) G.demarrer(C.URL, C.CLE, jeton, l.reference);
  }
  setInterval(etatEnvoi, 5000);
  function ecranAllume() {
    if (!("wakeLock" in navigator) || document.hidden || montre === null) return;
    navigator.wakeLock.request("screen").then(function (w) { veille = w; }, function () {});
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden && jeton) { ecranAllume(); if (l) charger(); } });

  window.addEventListener("online", function () { essais = 0; envoyer(); });      // réseau revenu : on envoie tout de suite

  // Lien collé à la main (appli ouverte sans passer par WhatsApp)
  $("ouvrir").onclick = function () { var m = /([0-9a-f]{32})\s*$/.exec($("lien").value); if (m) location.hash = m[1]; else erreur("Ce lien n'est pas complet. Copiez-le en entier."); };
  window.addEventListener("hashchange", function () { location.reload(); });
  if (jeton) charger(); else { dire("Ma livraison", "Ouvrez le lien reçu de VRAICHAN sur WhatsApp, ou collez-le ici."); S.montrer("v-lien", true); }
})();
