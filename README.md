# TriLog

Application web (PWA) de suivi sportif personnel : musculation, course et vélo.

## Fonctionnalités (version 2)

- Page d'accueil avec menu latéral ouvrable et compteurs d'activité.
- Musculation : séances par type (Push, Pull, Legs), exercices, séries (poids, répétitions), paliers de dégressif, côté gauche/droite, ressenti (1 à 10) et notes par exercice.
- Course et vélo : saisie des sorties (durée, distance, dénivelé, fréquence cardiaque, puissance pour le vélo).
- Chronomètre : minuteur de pause entre les séries et mode fractionné, avec signal sonore et décompte visible écran verrouillé (flux audio + Media Session).
- Installation sur l'écran d'accueil (PWA) et consultation hors ligne (service worker).
- Sans dépendance externe : le client Supabase est intégré au projet (plus de CDN).

## Architecture

- Front-end : HTML, CSS et JavaScript, hébergé sur GitHub Pages.
- Base de données : Supabase (PostgreSQL), accès sécurisé par authentification et Row Level Security (RLS).
- Chaque utilisateur ne peut accéder qu'à ses propres données.

## Développements prévus

- Import automatique des sorties depuis Strava (course et vélo).
- Suivi GPS en direct.
- Statistiques et analyses.
- Suivi nutritionnel.
