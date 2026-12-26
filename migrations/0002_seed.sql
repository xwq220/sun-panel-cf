-- Seed data for Sun-Panel CF
-- Default admin credentials: admin@sun.panel / 12345678 (CHANGE IMMEDIATELY after first login!)

INSERT OR IGNORE INTO user (id, username, password, name, head_image, status, role, mail)
VALUES (
  1,
  'admin@sun.panel',
  'pbkdf2_sha256$10000$a1b2c3d4e5f60718293a4b5c6d7e8f90$c83336c41227a6b0869a15fed128608d7b8cba7f31b8fed2631ab1c1004bfd9d',
  'Administrator',
  '',
  1,
  1,
  'admin@sun.panel'
);

-- Enable public guest browsing tied to admin account by default
INSERT OR IGNORE INTO system_setting (config_name, config_value)
VALUES
  ('panel_public_user_id', '1'),
  ('global_site_setting', '{"title":"Sun-Panel CF","faviconUrl":"/favicon.ico","icp":"","isEnableLoginCaptcha":false}');

-- Default user configuration (panel style & search engines)
INSERT OR IGNORE INTO user_config (user_id, panel_json, search_engine_json)
VALUES (
  1,
  '{"networkMode":"wan","showClock":true,"showSearch":true,"showProbe":true,"backgroundBlur":14,"backgroundOpacity":0.85}',
  '{"currentId":"google","engines":[{"id":"google","name":"Google","url":"https://www.google.com/search?q=%s","icon":"Search"},{"id":"bing","name":"Bing","url":"https://www.bing.com/search?q=%s","icon":"Globe"},{"id":"github","name":"GitHub","url":"https://github.com/search?q=%s","icon":"Github"},{"id":"duckduckgo","name":"DuckDuckGo","url":"https://duckduckgo.com/?q=%s","icon":"Compass"}]}'
);

-- Starter groups
INSERT OR IGNORE INTO item_icon_group (id, icon, title, only_name, description, sort, public_visit_hide, card_style, user_id)
VALUES
  (1, 'Cloud', 'Cloud & Infra', 'cloud-infra', 'Cloudflare & self-hosted infrastructure services', 1, 0, '{}', 1),
  (2, 'Code2', 'Developer Tools', 'dev-tools', 'Repositories, documentation, and daily dev tools', 2, 0, '{}', 1);

-- Starter navigation cards (demonstrating LAN/WAN switching and open-in-window modes)
INSERT OR IGNORE INTO item_icon (id, card_type, icon_json, title, only_name, url, lan_url, description, open_method, sort, background_color, item_icon_group_id, expand_param, user_id)
VALUES
  (1, 0, '{"itemType":1,"text":"CF","src":"","backgroundColor":"#f97316"}', 'Cloudflare Dashboard', 'cf-dash', 'https://dash.cloudflare.com', '', 'Workers, D1, R2, KV & DNS management', 2, '#f97316', 1, '{}', 1),
  (2, 0, '{"itemType":1,"text":"SP","src":"","backgroundColor":"#38bdf8"}', 'Sun-Panel Repo', 'sun-panel-repo', 'https://github.com/hslr-s/sun-panel', '', 'Original Go + Vue navigation panel', 2, '#38bdf8', 2, '{}', 1),
  (3, 0, '{"itemType":1,"text":"PM","src":"","backgroundColor":"#10b981"}', 'CF-Server-Monitor', 'cfsm-repo', 'https://github.com/huilang-me/CF-Server-Monitor', '', 'Server probe & theme store source', 2, '#10b981', 1, '{}', 1),
  (4, 0, '{"itemType":1,"text":"GH","src":"","backgroundColor":"#6366f1"}', 'GitHub', 'github', 'https://github.com', '', 'Code hosting and CI/CD workflows', 2, '#6366f1', 2, '{}', 1);

-- Default global theme
INSERT OR IGNORE INTO theme_config (scope, theme_id, theme_source, manifest_url, options_json)
VALUES ('global', 'aurora-glass', 'builtin', '', '{"compactCards":false}');
