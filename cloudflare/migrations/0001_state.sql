CREATE TABLE escala_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL DEFAULT 0,
  schedule_version INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT,
  schedule TEXT CHECK (schedule IS NULL OR json_valid(schedule)),
  restrictions TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(restrictions)),
  holidays TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(holidays))
);

INSERT INTO escala_state (id) VALUES (1);
