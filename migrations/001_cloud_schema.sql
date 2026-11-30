PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS tier_lists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tiers (
  id TEXT PRIMARY KEY,
  tier_list_id TEXT NOT NULL REFERENCES tier_lists(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#475569',
  position INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  tier_list_id TEXT NOT NULL REFERENCES tier_lists(id) ON DELETE CASCADE,
  title TEXT,
  original_filename TEXT NOT NULL,
  cover_url TEXT,
  description TEXT,
  game_url TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tier_list_games (
  id TEXT PRIMARY KEY,
  tier_list_id TEXT NOT NULL REFERENCES tier_lists(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  tier_id TEXT REFERENCES tiers(id) ON DELETE SET NULL,
  position INTEGER NOT NULL,
  UNIQUE (tier_list_id, game_id)
);

CREATE INDEX IF NOT EXISTS tiers_list_position_idx ON tiers(tier_list_id, position);
CREATE INDEX IF NOT EXISTS games_list_idx ON games(tier_list_id);
CREATE INDEX IF NOT EXISTS tier_list_games_lane_position_idx ON tier_list_games(tier_list_id, tier_id, position);

CREATE TRIGGER IF NOT EXISTS tier_list_games_tier_list_match_insert
BEFORE INSERT ON tier_list_games
WHEN NEW.tier_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM tiers WHERE id = NEW.tier_id AND tier_list_id = NEW.tier_list_id
)
BEGIN
  SELECT RAISE(ABORT, 'tier belongs to another tier list');
END;

CREATE TRIGGER IF NOT EXISTS tier_list_games_tier_list_match_update
BEFORE UPDATE OF tier_id, tier_list_id ON tier_list_games
WHEN NEW.tier_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM tiers WHERE id = NEW.tier_id AND tier_list_id = NEW.tier_list_id
)
BEGIN
  SELECT RAISE(ABORT, 'tier belongs to another tier list');
END;
