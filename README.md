# Conseiller Mineur OGame

Outil web qui calcule la prochaine amélioration la plus rentable pour un compte mineur (classe Collecteur).
Il ne fait que conseiller : toutes les actions se font à la main dans le jeu, conformément aux règles de Gameforge.

## Fonctions
- Prochain ordre : l'amélioration qui se rentabilise le plus vite (mines, énergie, technologie Plasma)
- File des 10 meilleures améliorations avec coût, gain par jour, temps de rentabilité et durée
- Production totale et bilan d'énergie par planète
- Sauvegarde dans le navigateur, et code d'export / import pour passer d'un appareil à l'autre

## Mise en ligne avec GitHub Pages
1. Mettre `index.html` à la racine du dépôt.
2. Sur GitHub : **Settings > Pages**, puis Source : **Deploy from a branch**, branche `main`, dossier `/ (root)`.
3. Le site est disponible à `https://<pseudo>.github.io/<depot>/`.

## Formules (approximations univers standard)
- Métal : 30 × N × 1,1^N, cristal : 20 × N × 1,1^N, deutérium : 10 × N × 1,1^N × (1,44 − 0,004 × T°max)
- Bonus : Plasma (+1 % / +0,66 % / +0,33 % par niveau), Collecteur +25 % de production et +10 % d'énergie, foreuses (plafond 50 %)
- Le coût et le gain sont convertis en équivalent métal au taux d'échange choisi (3:2:1 par défaut)
