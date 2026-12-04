# AGENTS.md

## Structure
- `server/` : Fastify (ESM), PostgreSQL via `pg` (pas d'ORM). Schéma : `server/src/db/schema.sql` (idempotent, appliqué au démarrage par `initDb`).
- `client/` : Vue 3 + Vite 4 + Tailwind 3. Palette : forest `#003B20`, mint `#F4F8F5`, lime `#B7F000`, flame `#FF6900`, fond blanc (thème clair uniquement).

## Commandes (depuis la racine)
- `npm run dev` : API :3001 + Vite :5173 (proxy `/api` vers 3001 dans `client/vite.config.js`). Le port 3000 est utilisé par un autre projet (KASA) sur ce poste.
- `npm run build` : build client (`client/dist`, servi par Fastify si présent)
- `npm test` : tests d'intégration API (`server/test/api.test.js`) sur la base `dsd2026_test`
- `npm run db:init` / `db:demo` / `db:reset` (reset = DROP de toutes les tables, destructif)

## Environnement
- Node 16.13 installé sur le poste : rester sur Vite 4 / @vitejs/plugin-vue 4 / Fastify 4 ; pas de `node --watch` (nodemon).
- PostgreSQL 17 local (service `postgresql-x64-17`), config dans `server/.env` (voir `.env.example`).
- Ne pas utiliser `npm install --prefix` : avec npm 8 cela ajoute une dépendance parasite `file:C:/Users/...`. Faire `cd server && npm install`.

## Vérification
1. `npm test` (tous les tests doivent passer)
2. `cd client && npx vite build`
