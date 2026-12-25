/* Page du client : il voit sa livraison, et seulement la sienne, avec le lien secret reçu sur WhatsApp */
(function () {
  var C = window.SUIVI, S = window.Suivi, $ = S.$, RYTHME = 15000;
  var jeton = S.jeton(), carte, camion, trace, arrivee, points = [], depuis = null, etat = null, vu = 0, minuteur, suivre = true, echecs = 0;
  $("aide").href = "https://wa.me/" + C.WHATSAPP;

  function garder(ls) { try { localStorage.setItem("vraichan_suivi", JSON.stringify(ls.slice(0, 20))); } catch (e) {} }
  function gardes() { try { return JSON.parse(localStorage.getItem("vraichan_suivi")) || []; } catch (e) { return []; } }

  function dire(titre, texte) { $("titre").textContent = titre; $("texte").textContent = texte || ""; }
  function infos(l) {
    var d = $("infos"); d.textContent = "";
    [["Commande", l.reference], ["Chargement", l.chargement], ["Destination", l.destination], ["Camion", l.camion], ["Chauffeur", l.chauffeur],
      ["Départ", S.heure(l.parti_le)], ["Arrivée", S.heure(l.arrive_le)]].forEach(function (x) {
      if (!x[1]) return;
      var t = document.createElement("dt"), v = document.createElement("dd"); t.textContent = x[0]; v.textContent = x[1]; d.append(t, v);
    });
  }

  function dessinerCarte(l) {
    if (!carte) {
      S.montrer("carte", true);
      carte = L.map("carte", { zoomControl: false }).setView([l.lat, l.lng], 14);
      L.control.zoom({ position: "topright", zoomInTitle: "Agrandir", zoomOutTitle: "Réduire" }).addTo(carte);
      carte.attributionControl.setPrefix(false);
      L.tileLayer(C.CARTE, { maxZoom: 19, attribution: C.CREDIT }).addTo(carte);
      trace = L.polyline([], { color: "#3e732b", weight: 5, opacity: .75 }).addTo(carte);
      camion = L.marker([l.lat, l.lng], { alt: "Camion", icon: L.divIcon({ className: "", iconSize: [44, 44], iconAnchor: [22, 22],
        html: '<div class="camion"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h11v3h4l3 4v5h-2a3 3 0 0 1-6 0H9a3 3 0 0 1-6 0H2V6a1 1 0 0 1 1-1zm3 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm10 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM14 10v2h5l-1.7-2H14z"/></svg></div>' }) }).addTo(carte);
      if (l.dest_lat != null && l.dest_lng != null) {
        arrivee = L.marker([l.dest_lat, l.dest_lng], { alt: "Destination", icon: L.divIcon({ className: "", iconSize: [20, 20], iconAnchor: [10, 10], html: '<div class="arrivee"></div>' }) }).addTo(carte);
        carte.fitBounds([[l.lat, l.lng], [l.dest_lat, l.dest_lng]], { padding: [40, 40], maxZoom: 15 });
      }
      carte.on("dragstart", function () { suivre = false; });   // le client regarde ailleurs : on ne le ramène pas de force
    }
    camion.setLatLng([l.lat, l.lng]);
    trace.setLatLngs(points);
    if (suivre && !carte.getBounds().pad(-.15).contains([l.lat, l.lng])) carte.panTo([l.lat, l.lng]);
  }
  function oterCarte() { if (carte) { carte.remove(); carte = null; } points = []; depuis = null; S.montrer("carte", false); }

  function fraicheur() {
    if (!etat || etat.statut !== "en_route") { S.montrer("etat", false); return; }
    S.montrer("etat", true);
    var age = etat.age_s == null ? null : etat.age_s + (Date.now() - vu) / 1000, vieux = age == null || age > 180;
    $("point").className = etat.en_pause ? "" : vieux ? "lent" : "vif";
    $("fraicheur").textContent = age == null ? "En attente de la première position" : "Position reçue " + S.duree(age) + (echecs > 1 ? ", votre téléphone n'a plus de réseau" : "");
    if (camion) $("carte").classList.toggle("vieux", vieux);
  }

  function afficher(l) {
    var avant = etat && etat.statut;
    etat = l; vu = Date.now();
    infos(l);
    S.montrer("prevenir", l.statut === "prevue" && notifPossible() && !$("prevenir").dataset.fait);
    if (l.statut !== "prevue") S.montrer("m-prevenir", false);
    if (l.statut === "en_route") {
      (l.trace || []).forEach(function (p) { points.push(p); });
      if (l.position_le) depuis = l.position_le;
      if (l.lat != null) dessinerCarte(l);
      var texte = l.en_pause ? "Le chauffeur a mis le partage de sa position en pause. Il reprendra bientôt." :
        etat.age_s > 180 ? "Le camion est sans doute dans une zone de réseau faible. La carte se met à jour dès qu'il revient." : "La carte avance toute seule, gardez cette page ouverte.";
      var titre = "Votre camion est en route";
      if (l.lat != null && l.dest_lat != null && l.dest_lng != null) {
        var km = S.km(l.lat, l.lng, l.dest_lat, l.dest_lng);
        if (km < .4) titre = "Votre camion arrive";
        else texte = "À environ " + (km < 10 ? km.toFixed(1).replace(".", ",") : Math.round(km)) + " km de vous à vol d'oiseau. " + texte;
      }
      dire(titre, texte);
      if (avant === "prevue") { document.title = "Camion en route – VRAICHAN"; if (navigator.vibrate) try { navigator.vibrate([200, 100, 200]); } catch (e) {} }
    } else {
      oterCarte();
      if (l.statut === "prevue") dire("Votre livraison se prépare", "Cette page montrera le camion dès son départ.");
      if (l.statut === "livree") dire("Votre livraison est arrivée", "Merci de votre confiance. La position du camion n'est plus partagée.");
      if (l.statut === "annulee") dire("Cette livraison est annulée", "Écrivez-nous pour en parler.");
      if (l.statut === "expiree") dire("Le suivi est terminé", "Le partage de position s'est arrêté. Écrivez-nous pour savoir où est votre livraison.");
    }
    fraicheur();
  }

  function charger() {
    clearTimeout(minuteur);
    S.appel("suivi_client_voir", { p_jeton: jeton, p_depuis: depuis }).then(function (l) {
      echecs = 0;
      if (!l) { etat = null; oterCarte(); S.montrer("etat", false); $("infos").textContent = ""; garder(gardes().filter(function (x) { return x.j !== jeton; }));
        dire("Ce lien ne correspond à aucune livraison", "Vérifiez le lien reçu sur WhatsApp, ou écrivez-nous."); return; }
      var ls = gardes().filter(function (x) { return x.j !== jeton; }); ls.unshift({ j: jeton, r: l.reference }); garder(ls);
      afficher(l);
      if (l.statut === "en_route" || l.statut === "prevue") relancer(l.statut === "prevue" ? 30000 : RYTHME);
    }, function (e) {
      echecs++;
      if (!etat) dire(e.reseau ? "Pas de réseau pour l'instant" : e.message, e.reseau ? "Nouvel essai dans quelques secondes." : "");
      fraicheur();
      if (e.reseau) relancer(Math.min(RYTHME * echecs, 60000));
    });
  }
  function relancer(t) { clearTimeout(minuteur); if (!document.hidden) minuteur = setTimeout(charger, t); }
  document.addEventListener("visibilitychange", function () { if (document.hidden) clearTimeout(minuteur); else if (jeton) charger(); });
  setInterval(fraicheur, 10000);

  // ---------- Notification au départ, même page fermée (Android ; sur iPhone, le message WhatsApp prévient) ----------
  function notifPossible() { return !!(C.VAPID_PUBLIQUE && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && Notification.permission !== "denied"); }
  function octets(s) { s = atob((s + "===".slice((s.length + 3) % 4)).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(s, function (c) { return c.charCodeAt(0); }); }
  $("prevenir").onclick = function () {
    var b = $("prevenir"); b.disabled = true;
    function fin(t, ok) { b.disabled = false; $("m-prevenir").textContent = t; S.montrer("m-prevenir", true); if (ok) { b.dataset.fait = 1; S.montrer("prevenir", false); } }
    Notification.requestPermission().then(function (p) {
      if (p !== "granted") return fin("Votre téléphone n'autorise pas les notifications. Vous pouvez garder cette page ouverte.");
      return navigator.serviceWorker.register("sw.js").then(function () { return navigator.serviceWorker.ready; })
        .then(function (r) { return r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octets(C.VAPID_PUBLIQUE) }); })
        .then(function (a) { return caches.open("vraichan-suivi").then(function (c) { return c.put("livraison", new Response(JSON.stringify({ jeton: jeton }))); }).then(function () {
          return S.appel("suivi_me_prevenir", { p_jeton: jeton, p_adresse: a.endpoint }); }); })
        .then(function () { fin("C'est noté : votre téléphone vous préviendra au départ du camion.", true); });
    }).catch(function () { fin("La notification n'a pas pu être activée. Vous pouvez garder cette page ouverte."); });
  };

  function accueil() {
    var ls = gardes(), z = $("liste");
    S.montrer("v-lien", true);
    dire("Suivre ma livraison", ls.length ? "Vos livraisons sur ce téléphone :" : "Ouvrez le lien de suivi que VRAICHAN vous a envoyé sur WhatsApp.");
    ls.forEach(function (x) { if (!/^[0-9a-f]{32}$/.test(x.j)) return; var a = document.createElement("a"); a.className = "btn clair"; a.href = "#" + x.j; a.textContent = x.r; z.appendChild(a); });
  }
  $("ouvrir").onclick = function () {
    var m = /([0-9a-f]{32})\s*$/.exec($("lien").value);
    if (m) location.hash = m[1]; else $("texte").textContent = "Ce lien n'est pas complet. Copiez-le en entier depuis WhatsApp.";
  };
  window.addEventListener("hashchange", function () { location.reload(); });
  if (jeton) charger(); else accueil();
})();
