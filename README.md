# TriLog

PWA de suivi sportif personnel : musculation, course, vélo et chronomètre.

## Fonctionnalités

- PWA installable (manifest, service worker, mode standalone, hors ligne en secours).
- Authentification par e-mail et mot de passe (Supabase Auth).
- Menu latéral ouvrable : Accueil, Séances, Chronomètre, Musculation (avec sous-menu : Séances, Modèles, Exercices), Course, Vélo.
- Accueil : gros boutons d'action (Muscu, Course, Vélo, Chrono), statistiques et dernières séances.
- Musculation :
  - Liste des séances types : chaque séance type est un bouton (croix de suppression à droite) qui ouvre un choix « Utiliser » ou « Modifier ».
  - Nouvelle séance en trois étapes, fil d'Ariane cliquable : Saisie des fixes, Saisie des variables, Valider la séance (chaque étape est accessible directement depuis le fil d'Ariane).
  - Saisie des fixes : date, modèle et type de séance (le type est automatiquement appliqué et verrouillé si un modèle est choisi).
  - Saisie des variables : titre de la séance, bouton d'ajout d'exercice (popup de sélection dans le catalogue, filtré par type de séance), blocs par exercice repliables (cliquer sur le nom pour réduire : il ne reste que l'en-tête), volet « Ressenti / note » masqué par défaut et affiché en appuyant sur son intitulé, dégressif inséré sous chaque série, chronomètre de repos par série, suppression de série.
  - Valider la séance : récapitulatif intelligent qui signale les anomalies série par série (les manques d'une même série sont mutualisés sur une seule ligne), affichage « Séance correcte » si tout est renseigné, et confirmation demandée en cas d'anomalies.
- Modèles : même structure de saisie que les séances, réutilisables, blocs d'exercices également repliables ; exercices proposés filtrés selon le type de la séance et le groupe musculaire renseigné dans la fiche de l'exercice.
- Exercices : catalogue personnel ; chaque exercice est un bouton qui ouvre sa fiche (groupe musculaire, caractère unilatéral, description, liens externes cliquables, note) ; bouton d'import des exercices de départ ; éditeur de la correspondance type de séance / groupes musculaires (personnalisable, vide = tous les groupes).
- Chronomètre : format 00:00.00 (minutes, secondes, centièmes), pré-réglages de repos, fractionné.
- Endurance : saisie d'activités course et vélo (à venir : import Strava).

## Fonctionnalités (v10) - principales nouveautés

- Page « Musculation » intermédiaire (accessible depuis le menu et l'arborescence) avec trois boutons : Séances, Séances types, Exercices.
- Fiche d'exercice : section « Liens » (boutons cliquables, ajout par +, suppression par croix) pour ranger par exemple les fiches RepCount ; script sql-v10.sql (colonne exercices.liens, exemple leg curl).
- Numérotation corrigée : les séries principales sont numérotées S1, S2, S3 consécutivement ; les dégressifs restent en base de données mais ne portent plus de numéro affiché.

- Titre « TriLog » de l'en-tête cliquable : retour à l'accueil.
- Arborescence de navigation sous l'en-tête (Accueil › Musculation › Séances › ...) : chaque niveau est cliquable pour naviguer ; le bouton Retour de la fiche d'exercice est supprimé.
- Séries issues d'une séance type : valeurs affichées en bleu ciel (objectif) ; elles deviennent blanches dès modification, ou par la coche verte à côté de la croix ; la validation de la séance signale les séries encore bleues.
- Dégressifs : plus d'étiquette D1, D2 en affichage (seule la série principale porte son numéro ; l'information reste en base).
- Côté gauche/droite demandé uniquement pour les exercices marqués unilatéraux dans leur fiche (colonne exercices.unilateral).
- Fiche d'exercice : groupe musculaire en liste déroulante, caractère unilatéral (coches Oui / Non), description, liens externes (ajout, ouverture, suppression), note.
- Script sql-v9.sql : colonnes unilateral et note, plus groupes musculaires, descriptions courtes et caractère unilatéral pour les exercices de départ.

## Technique

- Front 100 % statique : HTML, CSS et JavaScript, sans dépendance externe.
- Client Supabase intégré (REST + Auth), aucune bibliothèque CDN.
- Hébergement GitHub Pages : https://jenbam1n.github.io/trilog/
