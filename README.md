# Festivités TORONTO 2026 — Plateforme jeux & concours

Application web responsive : inscriptions, tirages au sort, poules, tableaux finaux, calendrier, résultats et administration.

- **Frontend** : Vue 3 + Vue Router + Tailwind CSS (Vite) — `client/`
- **Backend** : Node.js + Fastify — `server/`
- **Base de données** : PostgreSQL (SQL natif via `pg`, schéma dans `server/src/db/schema.sql`)

## Installation

Prérequis : Node.js ≥ 16.13 (18+ recommandé) et PostgreSQL ≥ 13.

```powershell
# 1. Configurer
copy server\.env.example server\.env   # puis renseigner DATABASE_URL, SESSION_SECRET, ADMIN_PASSWORD

# 2. Dépendances
npm install
npm run install:all

# 3. Créer la base si besoin + schéma + jeux par défaut + compte admin
npm run db:init
# (facultatif) 20 participants fictifs, mot de passe commun : demo2026!
npm run db:demo
```

## Lancement

```powershell
npm run dev        # API sur :3001 + site sur http://localhost:5173 (rechargement à chaud)
                   # (port 3001 car le 3000 est souvent occupé ; configurable via PORT dans server/.env)
```

Production (un seul processus sert l'API et le site compilé) :

```powershell
npm run build
$env:NODE_ENV="production"; npm start   # http://localhost:3001
```

Espace organisateur : `/admin` (identifiants `ADMIN_USERNAME` / `ADMIN_PASSWORD` du `.env`, créés au premier démarrage).

## Tests

```powershell
npm test
```

Les tests d'intégration utilisent une base distincte `dsd2026_test` (créée automatiquement, entièrement réinitialisée à chaque exécution). Ils refusent de tourner sur une base dont le nom ne contient pas `test`.

## Fonctionnement

| Règle | Mise en œuvre |
| --- | --- |
| RG01/RG03 — 1 e-mail = 1 participant | E-mail normalisé (minuscules, sans espaces) + contrainte `UNIQUE` et `CHECK` PostgreSQL (résiste aux inscriptions simultanées) |
| RG04 — compte participant sécurisé | E-mail professionnel **@gs2e.ci** obligatoire. Le participant crée son **mot de passe** (8 car. min., stocké chiffré bcrypt) à l'inscription et s'authentifie avec pour modifier sa fiche. En cas d'oubli, l'admin génère un mot de passe temporaire (onglet Participants) que le participant peut changer après connexion |
| RG05 | La modification met à jour la fiche existante (`update_count` incrémenté) |
| RG06 | Date/heure limite + fermeture manuelle ; contrôlées côté serveur pour la création ET la modification |
| RG07 | Choix NFS / BLUR dans *Jeux & formats* |
| RG08 | Format par discipline : poules + élimination, élimination directe, championnat, libre ; nombre de poules et qualifiés par poule |
| RG09/RG10 | Tirage → brouillon (ajustements manuels) → validé → publié |
| RG11/RG12 | Pages publiques uniquement pour les disciplines publiées ; aucune adresse e-mail ni téléphone exposé |

Espace participant (`/connexion` puis `/espace`) : le participant se connecte avec son e-mail @gs2e.ci et son mot de passe (session de 7 jours) et y retrouve ses disciplines, sa prochaine rencontre, l'historique animé de ses rencontres avec scores et issues (victoire/nul/défaite), son classement de poule, sa situation (poules, phase finale, finaliste, champion, éliminé), la progression globale de chaque compétition et le programme de toutes les rencontres publiées en cartes par jeu. Depuis `/espace/modifier`, il édite directement sa fiche sans repasser par le parcours d'inscription.

Dates clés : **date limite d'inscription le 14 décembre 2026** — passé ce délai, inscriptions et modifications des jeux/informations sont closes, mais le participant conserve l'accès en lecture à son espace (programme, avancement, éliminés) et **peut toujours changer son mot de passe**. **Début des compétitions : jeudi 17 décembre 2026** (paramètre `competition_start`, éditable dans Paramètres admin, mis en avant sur l'accueil et l'espace participant). Grande finale le 30 décembre 2026.

**Suppression de compte et forfaits** : avant la date limite, le participant peut supprimer son compte depuis la zone « Gestion du compte » de son espace (fin de participation, réinscription possible avec le même e-mail tant que les inscriptions sont ouvertes ; impossible s'il est déjà engagé dans un tirage). Après la date limite, la suppression est verrouillée mais le participant peut **déclarer forfait** par discipline ou pour tous les jeux — le forfait est **impossible avant la clôture des inscriptions** (bloqué côté serveur) : avant cela, le participant modifie simplement sa sélection de jeux. Une fois forfait, ses rencontres restantes sont automatiquement perdues (victoire de l'adversaire, propagation dans les tableaux), son compte et ses autres disciplines ne sont pas affectés. Le forfait est annulable uniquement si le tirage de la discipline n'a pas encore eu lieu ; les forfaits sont exclus des futurs tirages et visibles par l'administration.

Moteur de tournoi (`server/src/services/tournament.js`) : tirage aléatoire cryptographique, répartition en serpentin, round-robin (méthode du cercle), classement (3/1/0 pts, différence, buts marqués), tableau à têtes de série avec exemptions automatiques, propagation des vainqueurs, protection contre la modification d'un résultat déjà suivi.

Notifications automatiques sur la plateforme : publication des tirages, phase finale, calendrier (programmation, report, annulation), résultats, clôture des inscriptions.

**Alertes e-mail** (`server/src/services/mailer.js` + `scheduler.js`) : chaque participant reçoit automatiquement un e-mail lors de la création de son compte (confirmation avec disciplines et dates clés), de la réinitialisation de son mot de passe par l'admin (mot de passe temporaire inclus), de la publication du tirage d'une de ses disciplines, de la programmation de ses rencontres (« À vous de jouer »), la veille de chacun de ses matchs (rappel automatique horaire), et à l'approche du début des compétitions (J-7, J-3, J-1). L'admin peut aussi diffuser un message à tous les participants.

Envoi réel via **Resend** (API HTTPS, aucun SMTP nécessaire) — clé configurée dans *Paramètres*, expéditeur **« TORONTO 2026 »** ; un serveur SMTP classique reste disponible en alternative. **Attention** : le domaine jaguarsunsa.com est vérifié sur Resend : les e-mails partent de « TORONTO 2026 <no-reply@jaguarsunsa.com> » et atteignent toutes les adresses, y compris les @gs2e.ci. Sans Resend ni SMTP, les e-mails sont enregistrés en mode simulation (onglet *E-mails* : journal, statuts, renvoi des échecs, e-mail de test). Les secrets (clé Resend, mot de passe SMTP) ne sont jamais renvoyés par l'API.

**Quotas Resend (offre gratuite : 100/jour, 3000/mois)** : la file d'e-mails est priorisée (mots de passe et convocations d'abord, rappels ensuite), les envois au-delà du quota journalier/mensuel sont automatiquement mis en attente (`deferred`) et reprennent seuls à la réinitialisation du quota — aucun e-mail n'est perdu. Les compteurs de consommation et la file sont visibles dans l'onglet *E-mails*.

## Format de compétition : deux branches à élimination directe

Toutes les disciplines utilisent le même principe (`branches`) :

- les participants (ou équipes déjà formées) sont répartis en **deux branches A et B**, chacune un arbre d'élimination directe à générations successives (A1.1 vs A1.2 → A2.1, etc., jusqu'à la finale de branche) — jusqu'à 10 générations selon le nombre de participants ;
- le **vainqueur** de chaque match avance dans sa branche, le **vaincu** est conservé : la finale de branche désigne un vainqueur ET un vaincu ;
- la **finale** oppose le vainqueur de la branche A au vainqueur de la branche B (champion et finaliste) ; la **petite finale** oppose les deux vaincus de branches pour la **3e place** ;
- aucun match nul : chaque rencontre désigne obligatoirement un vainqueur ;
- **surplus** : si le nombre d'inscrits ne correspond pas à une distribution valide, on retient la plus grande distribution possible et **les derniers inscrits sont éjectés** (pas de repêchage) — ils reçoivent un e-mail d'information et voient leur statut « Non retenu » dans leur espace, leurs autres disciplines ne sont pas affectées ;
- cas limites : 2 retenus → finale directe ; 3 inscrits → 2 retenus + 1 éjecté ; moins de 2 → tirage impossible.

**Preuve d'équité** : chaque tirage enregistre une **graine aléatoire** (table `draw_records`) — l'ordre du tirage est déterministe à partir de cette graine (mélange mulberry32/Fisher-Yates de la liste triée par date d'inscription). L'endpoint `GET /api/admin/games/:id/draw/proof` rejoue le tirage et vérifie qu'il n'a pas été manipulé ; la graine est affichée publiquement sur la page de chaque compétition et dans l'administration. Les éjections sont toujours déterminées par ordre chronologique d'inscription, jamais par le hasard.

## Volets indépendants : jeu d'invisibilité et match de football

Deux volets indépendants des jeux & concours, avec leurs propres échéances configurables (Paramètres). La date limite des jeux (14 décembre) ne ferme pas ces volets : la création de compte reste possible après le 14/12 pour s'y inscrire, et un participant existant les rejoint depuis son espace sans recréer de compte. Services dédiés (`invisibility.js`, `football.js`) — le moteur de tournoi n'est pas utilisé.

### Jeu d'invisibilité (ami invisible)

- **Liste de référence** : l'admin importe le fichier Excel des collaborateurs (*Admin → Jeu d'invisibilité*), avec prévisualisation ligne par ligne (nouveaux, mises à jour, doublons, invalides) avant validation ; l'import ajoute ou met à jour, **jamais de suppression silencieuse**, historique tracé. Formats : `.xlsx` (recommandé) ou `.csv` — le vieux format `.xls` est refusé (rouvrir dans Excel et « Enregistrer sous » .xlsx). En-têtes tolérants (Nom/Prénom(s)/E-mail/Service, ou colonne combinée). Fichier d'exemple fourni : `collaborateurs-exemple.xlsx`.
- **Éligibilité** : l'inscription n'est autorisée que si l'adresse e-mail du participant figure dans la liste importée (vérification côté serveur).
- **Tirage** : un seul tirage global sur **toute la liste** — Fisher-Yates cryptographiquement sûr formant **une grande boucle** (A→B→C→…→A) : personne ne se tire soi-même, chacun donne et reçoit exactement une fois. Les correspondances sont figées et **jamais recalculées** ; « Tirer mon invisible » ne fait que révéler la correspondance préattribuée (mise à jour atomique — doubles clics impossibles). Refaire le tirage est impossible dès qu'une révélation a eu lieu.
- **Preuve d'intégrité** : empreinte SHA-256 des paires ordonnées avec sel secret côté serveur — « Vérifier l'intégrité » recalcule l'empreinte et contrôle l'unicité de la boucle sans exposer les correspondances.
- **Révélation** : urne animée, papier qui jaillit puis se déplie, confettis. Le résultat reste visible à chaque connexion ; les préférences (taille, pointure, envies) de chacun ne sont visibles que par la personne qui l'a tiré. Aucun e-mail ne contient le nom du collègue attribué.
- **Listes administratives** exportables en Excel : A inscrits · B non inscrits · C inscrits sans donneur parmi les inscrits · D inscrits ayant tiré un non-inscrit + récapitulatif statistique. Les collaborateurs ajoutés après le tirage sont signalés « hors boucle ».
- **Ouverture de la découverte** : annonce manuelle (bouton admin) ou automatique à la date configurée (planificateur, une seule fois).

### Match de football DSD vs DPEX

Inscription : équipe (DSD/DPEX) + catégorie (hommes/femmes) → quatre équipes ; effectifs illimités, modification/désinscription jusqu'à l'échéance. Listes nominatives visibles uniquement par les inscrits et l'admin (jamais d'e-mail ni de téléphone). Espace participant : équipe, adversaire, date/lieu, compte à rebours, score. Admin : effectifs avec coordonnées, fermeture manuelle, dates/lieux/scores, déplacements de joueurs avec historique, export Excel.

## Équipes

**BABIFOOT (duo)** : le coéquipier se choisit à l'inscription (e-mail) ou plus tard dans l'espace participant — invitation d'un inscrit ou notification par e-mail d'un non-inscrit, acceptation d'une seule invitation, **formation automatique en cas de choix mutuel**, impossibilité d'être sélectionné une fois en équipe, changement possible jusqu'à la date limite. Sans équipe complète au moment du tirage, le participant est exclu de la discipline (rappel automatique par e-mail à J-7/J-3/J-1). Les matchs affichent la composition des équipes.

**CALL OF DUTY (équipes)** : une partie de **dispatching** classe tous les participants. L'admin saisit le classement (*Tirages* → CALL OF DUTY) ; le nombre d'hôtes est calculé automatiquement pour des équipes de 3 à 5 équilibrées (ex. 12 → 4×3, 16 → 4×4, 20 → 5×4). Les meilleurs du classement deviennent **hôtes** et choisissent leurs coéquipiers **à tour de rôle depuis leur espace participant** (notification e-mail à chaque tour, l'admin peut choisir à la place d'un absent). À la fin de la draft, les équipes sont formées et chaque membre est notifié — puis le tirage de la compétition oppose les équipes en deux branches comme les autres disciplines.

## Déploiement gratuit : Netlify + Render + Neon

Architecture : **frontend statique sur Netlify**, **API Node sur Render**, **PostgreSQL sur Neon** — les trois en tier gratuit. Les appels `/api` du site Netlify sont proxifiés vers Render (même origine côté navigateur : cookies et sessions fonctionnent normalement).

### 0. Pousser le code sur GitHub

Le dépôt git local est prêt (commit initial fait). Crée un dépôt **privé** sur github.com puis :

```powershell
git remote add origin https://github.com/TON-USER/dsd2026.git
git branch -M main
git push -u origin main
```

### 1. Base de données — Neon (2 min)

1. Sur [neon.tech](https://neon.tech) : *New project* → nom `dsd2026`, région eu-central (Francfort)
2. Copie la chaîne de connexion (`postgres://...neon.tech/dsd2026?sslmode=require`)
3. Rien d'autre à faire : le schéma, les jeux et le compte admin sont créés automatiquement au premier démarrage du backend. SSL est activé automatiquement dès que l'URL contient `neon.tech` ou `sslmode=require`.

### 2. Backend — Render (3 min)

1. Sur [render.com](https://render.com) : *New → Blueprint* → connecte le dépôt GitHub — le fichier `render.yaml` configure tout (build `npm install`, start `npm start`, healthcheck `/api/health`)
2. Renseigne les variables marquées `sync: false` :
   - `DATABASE_URL` : la chaîne Neon copiée à l'étape 1
   - `ADMIN_PASSWORD` : un mot de passe fort (compte admin initial)
3. `SESSION_SECRET` et `CRON_SECRET` sont générés automatiquement — **copie la valeur de `CRON_SECRET`** pour l'étape 4
4. L'API est sur `https://dsd2026-api.onrender.com` — vérifie `https://dsd2026-api.onrender.com/api/health` → `{"status":"ok"}`

> **Plan gratuit Render** : le service s'endort après 15 min sans trafic — le premier chargement peut prendre ~50 s. L'étape 4 (ping horaire) garde aussi les e-mails de rappel actifs. Pour un usage soutenu le jour J, le plan payant (7 $/mois) supprime la mise en veille.

### 3. Frontend — Netlify (2 min)

1. Dans `netlify.toml` (à la racine), remplace `https://dsd2026-api.onrender.com` par l'URL réelle de ton service Render si elle diffère
2. Sur [netlify.com](https://netlify.com) : *Add new site → Import an existing project* → GitHub → choisis le dépôt
3. Netlify détecte `netlify.toml` automatiquement (build `client`, publish `client/dist`) — *Deploy*
4. Le site est en ligne sur `https://ton-site.netlify.app` avec HTTPS automatique. Tu peux ensuite attacher ton propre domaine (*Domain settings*)

### 4. Planificateur d'e-mails — cron externe (2 min)

Les e-mails partent instantanément, mais les **rappels** (veille de match, J-7/J-3/J-1, coéquipier babifoot) ont besoin d'un battement horaire. Sur [cron-job.org](https://cron-job.org) (gratuit) :

1. *Create cronjob* → URL : `https://dsd2026-api.onrender.com/api/cron/tick?key=VALEUR_DE_CRON_SECRET`
2. Fréquence : toutes les heures
3. Sans ping ou si le secret est absent, l'endpoint répond 403 — rien ne fuite.

### 5. Après le déploiement

- Configure la **clé Resend** dans *Admin → Paramètres* (les paramètres sont en base, donc partagent la même config partout)
- Change le mot de passe admin depuis *Paramètres*
- Teste un envoi réel depuis *Admin → E-mails*

## Déploiement alternatif (VPS)

1. `npm run build` puis `NODE_ENV=production npm start` derrière un reverse proxy HTTPS (Nginx/Caddy) — le cookie admin passe en `Secure` en production.
2. Définir un `SESSION_SECRET` long et aléatoire, et changer le mot de passe admin depuis *Paramètres*.
3. Sauvegarder la base régulièrement (`pg_dump`).
