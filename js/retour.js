// v1.12 (F44) : touche retour du téléphone (Android), geste retour, flèche Précédent du navigateur.
// Tant qu'au moins une fenêtre de l'appli est ouverte, UNE entrée d'historique « garde » est ajoutée. Un retour la
// consomme : la fenêtre du dessus se ferme (comme son bouton Fermer / Annuler) et, s'il en reste une ouverte, la
// garde est remise (deux fenêtres empilées = deux retours). Une fenêtre fermée par son bouton retire la garde
// (history.back silencieux) : aucun appui perdu ensuite. Aucune fenêtre ouverte : le retour garde son effet habituel.
// fenetres : [{ id, fermer() }] ; l'ouverture et la fermeture sont suivies par l'attribut « hidden » des éléments.

export function installerRetour(fenetres) {
  const liste = fenetres.map((f) => ({ ...f, el: document.getElementById(f.id) })).filter((f) => f.el);
  const pile = []; // fenêtres ouvertes, dans l'ordre d'ouverture
  let garde = false; // entrée d'historique de l'appli présente
  let ignorer = 0; // retours lancés par l'appli elle-même (popstate à ne pas traiter)
  let prevu = null;

  const majPile = () => {
    for (const f of liste) {
      const i = pile.indexOf(f);
      if (!f.el.hidden && i < 0) pile.push(f);
      else if (f.el.hidden && i >= 0) pile.splice(i, 1);
    }
  };
  // Remise en accord (après que l'appli a fini d'ouvrir / fermer ses fenêtres dans le même geste).
  const accorder = () => {
    prevu = null;
    majPile();
    if (ignorer > 0) return; // un retour silencieux est en cours : on attend son popstate
    if (pile.length && !garde) { history.pushState({ fsvFenetre: 1 }, ''); garde = true; }
    else if (!pile.length && garde) { garde = false; ignorer++; history.back(); }
    document.documentElement.dataset.retourGarde = garde ? '1' : '0';
  };
  const planifier = () => { if (!prevu) prevu = setTimeout(accorder, 30); };

  new MutationObserver(planifier).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });

  addEventListener('popstate', () => {
    garde = false;
    if (ignorer > 0) { ignorer--; planifier(); return; }
    majPile();
    const haut = pile[pile.length - 1];
    if (haut) { try { haut.fermer(); } catch (_) { /* rien */ } }
    planifier();
  });

  // Rechargement pendant qu'une fenêtre était ouverte : l'entrée « garde » restée est retirée sans bruit.
  if (history.state && history.state.fsvFenetre) { ignorer++; history.back(); }
  planifier();
}
