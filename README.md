# Conseiller Mineur OGame

Interface épurée façon OGame qui calcule le plan de construction optimal d'un compte mineur (classe Collecteur), à partir des stocks actuels, de la production et des ressources à venir.
Il ne fait que conseiller : toutes les actions se font à la main dans le jeu, conformément aux règles de Gameforge.

## Fonctions
- Barre de ressources en direct (stocks qui montent selon la production, plafond des hangars, énergie)
- Plan optimal : les 8 prochaines actions avec l'heure de lancement, selon les stocks, la production et les arrivages
- Pages Ressources, Installations, Recherche et Arrivages, plusieurs planètes
- Courbe de progression de la production, jour après jour
- Sauvegarde dans le navigateur, et code d'export / import pour passer d'un appareil à l'autre

## Mise en ligne avec GitHub Pages
1. Mettre `index.html` à la racine du dépôt.
2. Sur GitHub : **Settings > Pages**, puis Source : **Deploy from a branch**, branche `main`, dossier `/ (root)`.
3. Le site est disponible à `https://<pseudo>.github.io/<depot>/`.

## Formules (approximations univers standard)
- Métal : 30 × N × 1,1^N, cristal : 20 × N × 1,1^N, deutérium : 10 × N × 1,1^N × (1,44 − 0,004 × T°max)
- Bonus : Plasma (+1 % / +0,66 % / +0,33 % par niveau), Collecteur +25 % de production et +10 % d'énergie, foreuses (plafond 50 %)
- Le coût et le gain sont convertis en équivalent métal au taux d'échange choisi (3:2:1 par défaut)

## Script OGame Conseil (Tampermonkey)
`ogameconseil.user.js` lit les pages OGame que tu affiches (stocks, niveaux des bâtiments, recherches, classe), affiche le prochain conseil dans un encart et surligne le bâtiment à construire. Il transmet aussi ces données au site, qui se remplit tout seul.

Ce qu'il apporte en plus :
- calibrage sur la production réelle (page « Paramétrage de la production ») : formes de vie, officiers et alliance pris en compte
- arrivages lus dans la liste des mouvements de flotte (retours, transports)
- conseils : marchand pour lancer plus tôt, hangars pleins, ressources exposées aux raids, usine de robots, nanites, colonisation / Astrophysique
- notification quand la prochaine construction devient possible
- alerte sonore et notification à la fin des constructions (bâtiments, recherches, formes de vie, chantier spatial)
- panneau latéral lisible (repliable, à gauche ou à droite) et repères #1, #2… sur les tuiles des bâtiments
- sur chaque tuile : ce qu'il manque pour le niveau suivant et l'heure à laquelle il sera possible
- liste des planètes enrichie (prêt / prochaine heure / chantier en cours / hangar plein)
- barre de ressources enrichie (production par heure, temps avant hangar plein), état dans le titre de l'onglet
- résumé de l'empire dans le panneau et mode compact (optionnel)
- déconnexion et défense : ressources exposées au retour, transporteurs nécessaires pour un fleetsave, défense conseillée contre les raids (calculs uniquement)
- plan qui tient compte du plafond des hangars et propose de les agrandir quand la production perdue le justifie
- défense planifiée : objectif = butin possible pendant l'absence, part de la production réservée (20 % par défaut), repères « D +15 » sur la page Défense
- fiche ouverte : coût lu dans le jeu, converti en temps de production, et rentabilité si la description annonce un bonus de production (formes de vie comprises)

**Lecture et affichage uniquement** : le script ne clique sur rien, ne remplit aucun formulaire et n'envoie aucune requête au serveur du jeu.

Installation : installer l'extension Tampermonkey, puis ouvrir `https://sebastien1100-dev.github.io/OgameConseil/ogameconseil.user.js`.
