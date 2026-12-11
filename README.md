# Tribuna — Billetterie 3D

Démo de billetterie de stade en 3D : on survole le stade, on clique sur une section, et la caméra se place
**à la hauteur du siège** pour montrer exactement la vue sur le terrain avant l’achat.

Le stade est inspiré du **Stade Abdoulaye Wade (Diamniadio)** : un stade ovale d’environ 50 000 places
(48 888 dans la démo), deux anneaux et un toit qui couvre les tribunes. La forme est approximative.
Le match (Sénégal vs Côte d’Ivoire, samedi 27 mars 2027 à 20h00) est inventé.

**Démo – billetterie fictive** : aucun billet n’est vendu et aucun paiement réel n’est effectué.
Aucun logo officiel (FSF, CAF, FIFA) n’est utilisé, seulement du texte et les couleurs du Sénégal.
La marque « Tribuna » est inventée.

## Ressemblance avec le Stade Abdoulaye Wade

Reconstruit d’après des photos du stade et la description de l’architecte (Tabanlıoğlu Architects) :

- **Forme** : un seul volume en « coussin », plan rectangulaire aux grands coins arrondis, façade bombée
  qui s’enroule en haut vers le toit.
- **Façade** : peau de lames métalliques horizontales, éclairée la nuit en grandes bandes LED
  vert / jaune / rouge qui tournent lentement autour du stade. Le bouton « Façade » passe en éclairage blanc.
- **Lettrage** « STADE DU SENEGAL » et « Me ABDOULAYE WADE » sur les deux grandes façades.
- **Rez-de-chaussée vitré** et éclairé sous le débord de la façade, sur un podium.
- **Toit** couleur bronze en panneaux radiaux avec une grande ouverture au-dessus du terrain,
  sous-face en acier clair et fermes radiales.
- **Intérieur** : deux anneaux, sièges orange/jaune en bas et rouges en haut, le mot « GAINDE »
  écrit en sièges verts dans l’anneau supérieur, un anneau de panneaux LED entre les tribunes,
  deux écrans géants sous le toit.
- **Places VIP** : la tribune d’honneur au centre de la tribune principale (sections 101 à 103, 139 et 140,
  environ 2 700 places à 50 000 FCFA), avec des sièges gris anthracite à reflets dorés, un liseré doré,
  des loges vitrées éclairées entre les deux anneaux et la loge présidentielle au centre.
- **Loges VIP réservables** : 12 loges vitrées au-dessus de la tribune d’honneur, de part et d’autre
  de la loge présidentielle (non réservable). Une loge se réserve entière : 12 personnes,
  1 500 000 FCFA, avec buffet, salon VIP et parking. Un clic sur une loge place la caméra sur son balcon ;
  les loges déjà réservées sont éteintes.
- **Billets électroniques** : après le paiement fictif, chaque place (ou loge) reçoit un billet
  avec un QR code, la porte d’accès, la section, le rang, le siège et le nom du titulaire.
  « Mes billets » les affiche, « Imprimer / PDF » les imprime. Ils sont gardés dans le navigateur
  (localStorage) : à la visite suivante, leurs places restent vendues. « Effacer les billets de démo »
  libère tout. Chaque billet porte la mention « BILLET DE DÉMONSTRATION — NON VALABLE ».
- **Ambiance sonore** : rumeur de la foule, tambours sabar, vuvuzelas et clameurs, générés dans le
  navigateur (Web Audio, `src/audio.ts`) : aucun fichier audio, aucun droit d’auteur. Le son démarre
  au premier clic (règle des navigateurs). Il est étouffé à l’extérieur, monte en entrant dans le stade,
  et une clameur salue chaque commande. Le bouton « 🔊 Ambiance » le coupe (choix mémorisé).
- **Musique** : « Générique Gaïndé Yi », composé par @zoom_beat (TikTok), joué en boucle sous la foule
  (`public/music/zoom-beat.mp4`, seul le son est utilisé). Tous les droits sur ce morceau appartiennent
  à son auteur ; il est utilisé ici sous la responsabilité du propriétaire du dépôt. Les tambours
  générés se taisent quand la musique joue.
- **Abords** : grande esplanade avec de nombreux lampadaires, grand parking couvert d’ombrières
  solaires, autoroute avec des traînées de phares, bâtiments bas et lumières de Diamniadio au loin.

Les dimensions et les couleurs sont approximatives. Aucune photo n’est incluse dans le projet :
tout est dessiné par le code.

Sources : [Tabanlıoğlu Architects – Stade du Sénégal](https://www.tabanlioglu.com/project/stade-du-senegal/),
[Wikipédia – Abdoulaye Wade Stadium](https://en.wikipedia.org/wiki/Diamniadio_Olympic_Stadium), et des photos fournies par l’utilisateur.

Au chargement, une intro montre la façade éclairée, fait le tour du stade puis plonge dans l’arène
(bouton « Passer l’intro »). Le bouton « Vue extérieure » ramène dehors, et « Entrer dans le stade » ramène à l’intérieur.

Dans la vue 3D, les sièges ont leurs vraies couleurs. Les places vendues sont plus sombres, celles du panier
bleu clair, et le siège choisi blanc. Les couleurs VIP / Tribune / Populaire servent au surlignage et aux prix.

## Lancer le projet

```bash
npm install
npm run dev
```

Puis ouvrir l’adresse affichée (par défaut http://localhost:5173).

Version de production : `npm run build` (fichiers générés dans `dist/`), puis `npm run preview`.

## Fonctionnalités

- Stade entièrement généré par le code (aucun modèle 3D à télécharger) : terrain avec ses lignes, buts,
  deux anneaux de tribunes en 80 sections, toit, anneaux lumineux, panneaux LED et éclairage de nuit.
- Environ 49 000 sièges dessinés en une seule fois (`InstancedMesh`) pour rester fluide.
- Vue d’ensemble : la caméra tourne lentement ; survoler une section affiche son numéro, sa catégorie,
  son prix et le nombre de places libres.
- Catégories : **VIP** (50 000 FCFA), **Tribune** (10 000 FCFA), **Populaire** (2 000 FCFA).
- Accents vert, jaune et rouge du Sénégal sur un thème sombre.
- Clic sur une section : le meilleur siège libre est proposé et la caméra s’y rend (animation GSAP).
  Le plan de la section permet de choisir un autre siège. On peut faire glisser pour regarder autour de soi.
- Jusqu’à 6 billets côte à côte, panier, puis paiement de démonstration (Wave, Orange Money ou carte),
  avec un numéro de réservation fictif.
- Interface en français, adaptée au mobile (qualité graphique réduite sur téléphone : pas d’effet de halo).
- Touche **Échap** : retour à la vue d’ensemble.

## Structure

| Fichier | Rôle |
| --- | --- |
| `src/data.ts` | Match, catégories et prix, forme du stade, génération des sections et des sièges |
| `src/stadium.ts` | Construction de la scène 3D (terrain, gradins, sièges, toit, lumières) |
| `src/main.ts` | Rendu, caméra, survol et clic, panneau du siège, panier et paiement |
| `src/style.css` | Style de l’interface (thème sombre) |

## Personnaliser

- Match, date et stade : objet `EVENT` dans `src/data.ts`.
- Prix et couleurs : objet `CATEGORIES` dans `src/data.ts`.
- Nombre de rangs ou de sections : `TIERS` et `SECTIONS_PER_TIER` dans `src/data.ts`.

## Technologies

Vite, TypeScript, Three.js, GSAP. Pas de serveur : les places vendues sont générées au hasard
(avec une graine fixe) à chaque chargement.
