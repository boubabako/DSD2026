CREATE TABLE IF NOT EXISTS admin_users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS games (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'trophy',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  format TEXT NOT NULL DEFAULT 'branches'
    CHECK (format IN ('branches', 'pools_knockout', 'knockout', 'league', 'custom')),
  format_notes TEXT NOT NULL DEFAULT '',
  game_mode TEXT NOT NULL DEFAULT 'solo' CHECK (game_mode IN ('solo', 'duo', 'teams')),
  draw_seed TEXT NOT NULL DEFAULT '',
  pool_count INTEGER NOT NULL DEFAULT 2 CHECK (pool_count BETWEEN 1 AND 32),
  qualifiers_per_pool INTEGER NOT NULL DEFAULT 2 CHECK (qualifiers_per_pool BETWEEN 1 AND 16),
  draw_status TEXT NOT NULL DEFAULT 'none'
    CHECK (draw_status IN ('none', 'draft', 'validated', 'published')),
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS participants (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  password_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT participants_email_unique UNIQUE (email),
  CONSTRAINT participants_email_normalized CHECK (email = LOWER(BTRIM(email)))
);

-- migration douce : le mot de passe temporaire (mot de passe oublié) doit être changé à la première connexion
ALTER TABLE participants ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS registrations (
  id SERIAL PRIMARY KEY,
  participant_id INTEGER NOT NULL UNIQUE REFERENCES participants(id) ON DELETE CASCADE,
  update_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS registration_games (
  registration_id INTEGER NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  forfeited BOOLEAN NOT NULL DEFAULT FALSE,
  ejected BOOLEAN NOT NULL DEFAULT FALSE,
  forfeited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (registration_id, game_id)
);

CREATE TABLE IF NOT EXISTS suggestions (
  id SERIAL PRIMARY KEY,
  participant_id INTEGER NOT NULL UNIQUE REFERENCES participants(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tournament_phases (
  id SERIAL PRIMARY KEY,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('pool', 'knockout', 'league', 'custom')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pools (
  id SERIAL PRIMARY KEY,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  phase_id INTEGER REFERENCES tournament_phases(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (game_id, name)
);

CREATE TABLE IF NOT EXISTS pool_participants (
  pool_id INTEGER NOT NULL REFERENCES pools(id) ON DELETE CASCADE,
  participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  seed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (pool_id, participant_id)
);

CREATE TABLE IF NOT EXISTS matches (
  id SERIAL PRIMARY KEY,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  phase_id INTEGER REFERENCES tournament_phases(id) ON DELETE CASCADE,
  pool_id INTEGER REFERENCES pools(id) ON DELETE SET NULL,
  round INTEGER NOT NULL DEFAULT 1,
  position INTEGER NOT NULL DEFAULT 0,
  participant1_id INTEGER REFERENCES participants(id) ON DELETE SET NULL,
  participant2_id INTEGER REFERENCES participants(id) ON DELETE SET NULL,
  scheduled_at TIMESTAMPTZ,
  location TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'live', 'finished', 'postponed', 'cancelled')),
  next_match_id INTEGER REFERENCES matches(id) ON DELETE SET NULL,
  next_slot SMALLINT CHECK (next_slot IN (1, 2)),
  loser_next_match_id INTEGER REFERENCES matches(id) ON DELETE SET NULL,
  loser_next_slot SMALLINT CHECK (loser_next_slot IN (1, 2)),
  branch TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL DEFAULT '',
  is_bye BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Équipes (babifoot : 2 joueurs, call of duty : taille variable)
CREATE TABLE IF NOT EXISTS teams (
  id SERIAL PRIMARY KEY,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  captain_id INTEGER REFERENCES participants(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS team_members (
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('host', 'captain', 'member')),
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (team_id, participant_id)
);

-- Invitations de coéquipier babifoot
CREATE TABLE IF NOT EXISTS team_invitations (
  id SERIAL PRIMARY KEY,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  inviter_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  invitee_id INTEGER REFERENCES participants(id) ON DELETE CASCADE,
  invitee_email TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  UNIQUE (game_id, inviter_id, invitee_email)
);

-- Draft Call of Duty (dispatching + choix des coéquipiers par les hôtes)
CREATE TABLE IF NOT EXISTS cod_drafts (
  id SERIAL PRIMARY KEY,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'ranking' CHECK (status IN ('ranking', 'drafting', 'done')),
  ranking JSONB NOT NULL DEFAULT '[]',
  hosts JSONB NOT NULL DEFAULT '[]',
  current_turn INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cod_draft_picks (
  id SERIAL PRIMARY KEY,
  draft_id INTEGER NOT NULL REFERENCES cod_drafts(id) ON DELETE CASCADE,
  host_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  picked_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  pick_order INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Journal de tirage (preuve d'équité : graine + listes)
CREATE TABLE IF NOT EXISTS draw_records (
  id SERIAL PRIMARY KEY,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  seed TEXT NOT NULL,
  participants JSONB NOT NULL DEFAULT '[]',
  ejected JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS match_results (
  match_id INTEGER PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
  score1 INTEGER CHECK (score1 >= 0),
  score2 INTEGER CHECK (score2 >= 0),
  winner_id INTEGER REFERENCES participants(id) ON DELETE SET NULL,
  validated BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rewards (
  id SERIAL PRIMARY KEY,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  rank INTEGER NOT NULL CHECK (rank >= 1),
  label TEXT NOT NULL,
  UNIQUE (game_id, rank)
);

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  type TEXT NOT NULL DEFAULT 'info',
  title TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  game_id INTEGER REFERENCES games(id) ON DELETE CASCADE,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_logs (
  id SERIAL PRIMARY KEY,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'info',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'simulated', 'deferred')),
  priority INTEGER NOT NULL DEFAULT 5,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ
);

-- statuts ajoutés après coup : 'approval' (validation admin obligatoire) et 'cancelled'
-- la contrainte d'origine est remplacée par la liste complète
ALTER TABLE email_logs DROP CONSTRAINT IF EXISTS email_logs_status_check;
ALTER TABLE email_logs ADD CONSTRAINT email_logs_status_check CHECK (status IN ('approval', 'pending', 'sent', 'failed', 'simulated', 'deferred', 'cancelled'));

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  actor TEXT NOT NULL DEFAULT 'system',
  action TEXT NOT NULL,
  entity TEXT,
  entity_id INTEGER,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_registration_games_game ON registration_games(game_id);
CREATE INDEX IF NOT EXISTS idx_matches_game ON matches(game_id);
CREATE INDEX IF NOT EXISTS idx_matches_pool ON matches(pool_id);
CREATE INDEX IF NOT EXISTS idx_matches_scheduled ON matches(scheduled_at);
CREATE INDEX IF NOT EXISTS idx_pool_participants_participant ON pool_participants(participant_id);
CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_logs_created ON email_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_logs_status ON email_logs(status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);


-- ============================================================
-- VOLET JEU D'INVISIBILITE (ami invisible) — independant du moteur de tournoi
-- ============================================================

-- Lots d'import du fichier Excel des collaborateurs (tracabilite)
CREATE TABLE IF NOT EXISTS import_batches (
  id SERIAL PRIMARY KEY,
  filename TEXT NOT NULL DEFAULT '',
  total_rows INTEGER NOT NULL DEFAULT 0,
  valid_rows INTEGER NOT NULL DEFAULT 0,
  duplicate_rows INTEGER NOT NULL DEFAULT 0,
  invalid_rows INTEGER NOT NULL DEFAULT 0,
  imported_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Population de reference : tous les collaborateurs de l'entreprise (fichier Excel)
CREATE TABLE IF NOT EXISTS collaborators (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT '',
  import_batch_id INTEGER REFERENCES import_batches(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Lots de tirage (preuve d'integrite sans exposer les correspondances)
CREATE TABLE IF NOT EXISTS draw_batches (
  id SERIAL PRIMARY KEY,
  collaborator_count INTEGER NOT NULL,
  sha256_proof TEXT NOT NULL,
  salt TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- La grande boucle : chaque donneur offre a exactement un beneficiaire — JAMAIS modifiee apres generation
CREATE TABLE IF NOT EXISTS invisibility_draw (
  id SERIAL PRIMARY KEY,
  draw_batch_id INTEGER NOT NULL REFERENCES draw_batches(id) ON DELETE CASCADE,
  giver_email TEXT NOT NULL,
  receiver_email TEXT NOT NULL,
  position INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(draw_batch_id, giver_email),
  UNIQUE(draw_batch_id, receiver_email)
);

-- Participation au jeu d'invisibilite (independante des autres volets)
CREATE TABLE IF NOT EXISTS invisibility_participants (
  id SERIAL PRIMARY KEY,
  participant_id INTEGER NOT NULL UNIQUE REFERENCES participants(id) ON DELETE CASCADE,
  collaborator_id INTEGER NOT NULL REFERENCES collaborators(id),
  clothing_size TEXT NOT NULL DEFAULT '',
  shoe_size TEXT NOT NULL DEFAULT '',
  wishlist TEXT NOT NULL DEFAULT '',
  revealed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Vagues de retardataires du jeu d'invisibilite : chaines circulaires independantes,
-- creees manuellement par l'admin apres la cloture. AUCUN lien avec la boucle
-- principale du tirage au sort — les deux systemes ne se melangent jamais.
CREATE TABLE IF NOT EXISTS invisibility_late_waves (
  id SERIAL PRIMARY KEY,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS invisibility_late_members (
  id SERIAL PRIMARY KEY,
  wave_id INTEGER NOT NULL REFERENCES invisibility_late_waves(id) ON DELETE CASCADE,
  participant_id INTEGER NOT NULL UNIQUE REFERENCES participants(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  target_participant_id INTEGER REFERENCES participants(id),
  clothing_size TEXT NOT NULL DEFAULT '',
  shoe_size TEXT NOT NULL DEFAULT '',
  wishlist TEXT NOT NULL DEFAULT '',
  temp_password TEXT NOT NULL DEFAULT '',
  accepted_at TIMESTAMPTZ,
  revealed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_late_members_wave ON invisibility_late_members(wave_id);
-- migration : la colonne existe sur les nouvelles installations ; ALTER idempotent pour les anciennes
ALTER TABLE invisibility_late_members ADD COLUMN IF NOT EXISTS temp_password TEXT NOT NULL DEFAULT '';

-- ============================================================
-- VOLET MATCH DE FOOTBALL DSD vs DPEX — independant du moteur de tournoi
-- ============================================================

CREATE TABLE IF NOT EXISTS football_registrations (
  id SERIAL PRIMARY KEY,
  participant_id INTEGER NOT NULL UNIQUE REFERENCES participants(id) ON DELETE CASCADE,
  team TEXT NOT NULL CHECK(team IN ('DSD', 'DPEX')),
  sex TEXT NOT NULL CHECK(sex IN ('H', 'F')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE football_registrations ADD COLUMN IF NOT EXISTS played BOOLEAN NOT NULL DEFAULT FALSE;

-- Les deux rencontres (hommes / femmes) : date, lieu, scores
CREATE TABLE IF NOT EXISTS football_matches (
  id SERIAL PRIMARY KEY,
  sex TEXT NOT NULL UNIQUE CHECK(sex IN ('H', 'F')),
  match_date TIMESTAMPTZ,
  location TEXT NOT NULL DEFAULT '',
  score_dsd INTEGER,
  score_dpex INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Historique des deplacements manuels de joueurs entre equipes
CREATE TABLE IF NOT EXISTS football_moves (
  id SERIAL PRIMARY KEY,
  participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  from_team TEXT,
  to_team TEXT NOT NULL,
  moved_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_collaborators_email ON collaborators(email);
CREATE INDEX IF NOT EXISTS idx_invisibility_draw_batch ON invisibility_draw(draw_batch_id);
CREATE INDEX IF NOT EXISTS idx_football_registrations_team ON football_registrations(team, sex);

-- ---------------------------------------------------------------------------
-- Format tables convergentes (Ludo, 8 Américain) : la table de 4 est l'unité,
-- les 2 premiers avancent et forment de nouvelles tables jusqu'à la table finale.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS game_tables (
  id SERIAL PRIMARY KEY,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  round INTEGER NOT NULL DEFAULT 1,
  position INTEGER NOT NULL DEFAULT 0,
  branch TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'finished')),
  next_table_id INTEGER REFERENCES game_tables(id) ON DELETE SET NULL,
  loser_next_table_id INTEGER REFERENCES game_tables(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS game_table_players (
  id SERIAL PRIMARY KEY,
  table_id INTEGER NOT NULL REFERENCES game_tables(id) ON DELETE CASCADE,
  participant_id INTEGER REFERENCES participants(id) ON DELETE CASCADE,
  slot INTEGER NOT NULL DEFAULT 0,
  rank INTEGER,
  source_table_id INTEGER REFERENCES game_tables(id) ON DELETE SET NULL,
  UNIQUE (table_id, participant_id)
);

-- programmation des tables (comme les matchs)
ALTER TABLE game_tables ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;
ALTER TABLE game_tables ADD COLUMN IF NOT EXISTS location TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_game_tables_game ON game_tables(game_id, branch, round, position);
CREATE INDEX IF NOT EXISTS idx_game_table_players_table ON game_table_players(table_id);

-- le format 'tables' rejoint les formats autorisés
ALTER TABLE games DROP CONSTRAINT IF EXISTS games_format_check;
ALTER TABLE games ADD CONSTRAINT games_format_check CHECK (format IN ('branches', 'pools_knockout', 'knockout', 'league', 'custom', 'tables'));

-- ludo et 8 américain adoptent le format tables convergentes
UPDATE games SET format = 'tables' WHERE slug IN ('ludo', 'cartes') AND format = 'branches';

-- rappels automatiques de matchs supprimés : ceux encore en file sont annulés une fois pour toutes
UPDATE email_logs SET status = 'cancelled', error = 'rappels automatiques désactivés par l’administration'
WHERE type IN ('match-reminder', 'reminder') AND status IN ('pending', 'deferred');
