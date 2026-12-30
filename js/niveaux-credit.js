/* Crédit VRAICHAN par niveaux (décidé par le gérant le 30/12/2026).
   Les niveaux s'ajoutent aux règles du 14/12 : plafond 0 à l'ouverture, dossier vérifié, paiement 7 jours après la
   livraison, chèque de garantie au-dessus de 2 000 000 F, crédit bloqué au 1er jour de retard, compte suspendu à 15 jours,
   5 000 000 F au total pour tous les clients. Rien ne s'ouvre tout seul : le gérant valide chaque plafond dans la gestion. */
(function () {
  var NIVEAUX = [
    { n: 1, plafond: 1000000, comptant: 2, texte: "après 2 commandes payées comptant" },
    { n: 2, plafond: 2000000, aTemps: 5, texte: "après 5 commandes payées à temps" },
    { n: 3, plafond: 4000000, aTemps: 10, cheque: true, texte: "après 10 commandes payées à temps, avec chèque de garantie" }
  ];
  var jour = function (d) { return d ? String(d).slice(0, 10) : ""; };

  /* commandes : lignes de la vue commandes_pro (total, montant_paye, mode, statut, echeance, id)
     paiements : lignes de la vue paiements_pro (commande_id, cree_le) pour savoir quand la commande a été soldée */
  function calculer(commandes, paiements) {
    var dernier = {};
    (paiements || []).forEach(function (p) {
      if (p.statut && p.statut !== "reussi") return;
      var d = jour(p.confirme_le || p.cree_le);
      if (!dernier[p.commande_id] || d > dernier[p.commande_id]) dernier[p.commande_id] = d;
    });
    var comptant = 0, aTemps = 0;
    (commandes || []).forEach(function (c) {
      if (c.statut === "annulee" || c.statut === "nouvelle" || !(Number(c.total) > 0)) return;
      if (Number(c.montant_paye) < Number(c.total)) return;
      if (c.mode === "comptant") { comptant++; aTemps++; return; }
      var fin = dernier[c.id];
      if (!c.echeance || (fin && fin <= jour(c.echeance))) aTemps++;
    });
    var atteint = null;
    NIVEAUX.forEach(function (l) {
      var ok = l.comptant ? comptant >= l.comptant : (atteint && aTemps >= l.aTemps);
      if (ok) atteint = l;
    });
    var suivant = NIVEAUX[atteint ? atteint.n : 0] || null;
    var manque = suivant ? (suivant.comptant ? suivant.comptant - comptant : suivant.aTemps - aTemps) : 0;
    return { comptant: comptant, aTemps: aTemps, niveau: atteint, suivant: suivant, manque: Math.max(manque, 0) };
  }
  window.VRAICHAN_NIVEAUX = { liste: NIVEAUX, calculer: calculer };
})();
