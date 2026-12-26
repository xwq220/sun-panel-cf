-- Cloudflare D1 Schema for Sun-Panel CF
-- Mapped from hslr-s/sun-panel SQLite GORM models

CREATE TABLE IF NOT EXISTS user (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  head_image TEXT NOT NULL DEFAULT '',
  status INTEGER NOT NULL DEFAULT 1,      -- 1: active, 2: disabled, 3: inactive
  role INTEGER NOT NULL DEFAULT 2,        -- 1: admin, 2: normal user
  mail TEXT NOT NULL DEFAULT '',
  referral_code TEXT NOT NULL DEFAULT '',
  token TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_user_username ON user(username);
CREATE INDEX IF NOT EXISTS idx_user_token ON user(token);

CREATE TABLE IF NOT EXISTS item_icon_group (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  icon TEXT NOT NULL DEFAULT 'LayoutGrid',
  title TEXT NOT NULL,
  only_name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  public_visit_hide INTEGER NOT NULL DEFAULT 0,
  card_style TEXT NOT NULL DEFAULT '{}',
  user_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_group_user_sort ON item_icon_group(user_id, sort);

CREATE TABLE IF NOT EXISTS item_icon (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_type INTEGER NOT NULL DEFAULT 0,   -- 0: normal link, 1: built-in app, 2: probe widget
  icon_json TEXT NOT NULL DEFAULT '{}',
  title TEXT NOT NULL,
  only_name TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  lan_url TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  open_method INTEGER NOT NULL DEFAULT 2, -- 1: current tab, 2: new tab, 3: popup window/iframe
  sort INTEGER NOT NULL DEFAULT 0,
  background_color TEXT NOT NULL DEFAULT '',
  item_icon_group_id INTEGER NOT NULL,
  expand_param TEXT NOT NULL DEFAULT '{}',
  user_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (item_icon_group_id) REFERENCES item_icon_group(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_icon_group_sort ON item_icon(user_id, item_icon_group_id, sort);

CREATE TABLE IF NOT EXISTS user_config (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE,
  panel_json TEXT NOT NULL DEFAULT '{}',
  search_engine_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS module_config (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  value_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(user_id, name),
  FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS file (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  src TEXT NOT NULL,                      -- R2 object key e.g. uploads/2026/12/abc.png
  user_id INTEGER NOT NULL,
  file_name TEXT NOT NULL,
  type INTEGER NOT NULL DEFAULT 2,        -- 1: wallpaper, 2: card icon, 0: other
  ext TEXT NOT NULL DEFAULT '',
  size INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_file_user ON file(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS system_setting (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  config_name TEXT NOT NULL UNIQUE,
  config_value TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS notice (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  display_type INTEGER NOT NULL DEFAULT 2, -- 1: login page, 2: home page
  one_read INTEGER NOT NULL DEFAULT 1,
  url TEXT NOT NULL DEFAULT '',
  is_login INTEGER NOT NULL DEFAULT 0,
  user_id INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS open_api_token (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL UNIQUE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
);

-- Theme registry & user-selected theme preferences (inspired by CF-Server-Monitor Theme Store)
CREATE TABLE IF NOT EXISTS theme_config (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scope TEXT NOT NULL UNIQUE,              -- 'global' or 'user:<id>'
  theme_id TEXT NOT NULL DEFAULT 'aurora-glass',
  theme_source TEXT NOT NULL DEFAULT 'builtin', -- 'builtin' | 'remote'
  manifest_url TEXT NOT NULL DEFAULT '',
  options_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
