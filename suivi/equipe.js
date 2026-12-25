/* Livraisons, côté VRAICHAN : même connexion que gestion.html */
(function () {
  var C = window.SUIVI, S = window.Suivi, $ = S.$, sb = window.supabase.createClient(C.URL, C.CLE), commandes = [], tels = {};
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var LIB = { prevue: "Prête", en_route: "En route", livree: "Livrée", annulee: "Annulée" }, CLASSE = { prevue: "en_attente", en_route: "valide", livree: "livree", annulee: "annulee" };
  function msg(t, ok) { $("m").textContent = t || ""; $("m").className = "msg " + (ok ? "ok" : "err"); }
  try { tels = JSON.parse(localStorage.getItem("vraichan_chauffeurs")) || {}; } catch (e) {}

  // « 5.3599, -4.0083 », ou un lien Google Maps contenant la position
  function position(t) {
    if (!t.trim()) return null;
    var m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(t) || /[?&](?:q|query|destination)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/.exec(t) || /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(t) || /^\s*(-?\d+[.]\d+)\s*[,; ]\s*(-?\d+[.]\d+)\s*$/.exec(t);
    return m ? { lat: Number(m[1]), lng: Number(m[2]) } : undefined;
  }
  function texteChauffeur(l) {
    return "Bonjour " + l.chauffeur_nom + ", voici votre livraison VRAICHAN " + l.reference + (l.destination ? " pour " + l.destination : "") +
      ".\nOuvrez ce lien au départ du camion : " + S.lienChauffeur(l.jeton_chauffeur) + "\nCe lien est pour vous seul.\nVRAICHAN SARL, contact@vraichan.com";
  }

  async function charger() {
    var s = await sb.auth.getSession(), a = s.data.session ? await sb.rpc("est_equipe") : { data: false };
    S.montrer("v-connexion", !a.data); S.montrer("v-gestion", !!a.data);
    if (!a.data) return;
    var r = await sb.from("commandes").select("id, numero, statut, adresse_livraison, ville_livraison, clients(raison_sociale, nom_contact, telephone, whatsapp), lignes_commande(designation, quantite, unite)")
      .in("statut", ["devis", "confirmee", "en_livraison", "payee"]).order("created_at", { ascending: false }).limit(100);
    commandes = r.data || [];
    $("commande").innerHTML = '<option value="">Sans commande en ligne</option>' + commandes.map(function (c) { var k = c.clients || {}; return "<option value='" + esc(c.id) + "'>" + esc(c.numero + " · " + (k.raison_sociale || k.nom_contact || "Client")) + "</option>"; }).join("");
    lister();
  }
  $("commande").onchange = function () {
    var c = commandes.find(function (x) { return x.id === $("commande").value; }); if (!c) return;
    var k = c.clients || {};
    $("client_nom").value = k.raison_sociale || k.nom_contact || ""; $("client_tel").value = k.whatsapp || k.telephone || "";
    $("destination").value = c.adresse_livraison || c.ville_livraison || "";
    $("chargement").value = (c.lignes_commande || []).map(function (x) { return x.quantite + " " + x.unite + " " + x.designation; }).join(", ");
  };

  async function lister() {
    var r = await sb.from("suivi_livraisons").select("*").order("cree_le", { ascending: false }).limit(50), d = r.data || [];
    if (r.error) { msg(r.error.message); return; }
    $("t").innerHTML = d.length ? d.map(function (l) {
      var fini = l.statut === "livree" || l.statut === "annulee", depasse = l.statut === "en_route" && new Date(l.expire_le) < new Date();
      var etat = depasse ? "Temps dépassé" : LIB[l.statut] + (l.en_pause ? ", en pause" : "");
      var detail = l.statut === "livree" ? "à " + S.heure(l.arrive_le) : l.statut === "en_route" && !depasse ? (l.position_le ? "position " + S.duree((Date.now() - new Date(l.position_le)) / 1000) : "pas encore de position") : "";
      return "<tr><td><b>" + esc(l.reference) + "</b></td><td>" + esc(l.client_nom) + "<br><span class='muted'>" + esc(l.destination) + "</span></td><td>" + esc(l.chauffeur_nom) + "<br><span class='muted'>" + esc(l.camion) +
        "</span></td><td><span class='badge " + (depasse ? "retard" : CLASSE[l.statut]) + "'>" + etat + "</span><br><span class='muted'>" + detail + "</span></td><td>" + (fini ? "" :
        "<a class='btn wa p' target='_blank' rel='noopener' href='" + esc(S.wa(tels[l.id], texteChauffeur(l))) + "'>Lien au chauffeur</a> " +
        "<a class='btn l p' target='_blank' rel='noopener' href='" + esc(S.lien(l.jeton_client)) + "'>Voir la carte</a> " +
        (l.statut === "en_route" ? "<a class='btn l p' target='_blank' rel='noopener' href='" + esc(S.wa(l.client_tel, S.texteDepart(l))) + "'>Prévenir le client</a> <button class='btn v p' data-fin='livree' data-id='" + esc(l.id) + "'>Livrée</button> " : "") +
        "<button class='btn l p' data-fin='annulee' data-id='" + esc(l.id) + "'>Annuler</button>") + "</td></tr>";
    }).join("") : "<tr><td colspan='5' class='muted'>Aucune livraison pour l'instant.</td></tr>";
    document.querySelectorAll("[data-fin]").forEach(function (b) { b.onclick = async function () {
      if (!b.dataset.sur) { b.dataset.sur = 1; b.textContent = "Confirmer ?"; return; }
      var x = await sb.rpc("suivi_terminer", { p_id: b.dataset.id, p_statut: b.dataset.fin }); if (x.error) msg(x.error.message); lister(); }; });
  }

  $("f").onsubmit = async function (e) {
    e.preventDefault();
    var p = { commande_id: $("commande").value }, pos = position($("position").value);
    if (pos === undefined) { msg("Position du chantier illisible. Écrivez par exemple 5.3599, -4.0083, ou laissez vide."); return; }
    if (S.tel($("chauffeur_tel").value).length < 11 || S.tel($("client_tel").value).length < 11) { msg("Vérifiez les numéros WhatsApp : dix chiffres, par exemple 07 00 00 00 00."); return; }
    ["client_nom", "client_tel", "chargement", "destination", "chauffeur_nom", "camion", "duree_max_h"].forEach(function (k) { p[k] = $(k).value; });
    if (pos) { p.dest_lat = pos.lat; p.dest_lng = pos.lng; }
    var r = await sb.rpc("suivi_creer", { p: p });
    if (r.error) { msg(r.error.message); return; }
    tels[r.data[0].id] = $("chauffeur_tel").value; try { localStorage.setItem("vraichan_chauffeurs", JSON.stringify(tels)); } catch (x) {}
    $("f").reset(); msg("Livraison prête. Envoyez maintenant son lien au chauffeur.", true); lister();
  };
  setInterval(function () { if (!document.hidden && !document.querySelector("[data-sur]") && !$("v-gestion").classList.contains("cache")) lister(); }, 20000);
  charger();
})();
