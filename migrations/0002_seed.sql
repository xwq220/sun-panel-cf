-- Seed data for Solis-Panel
-- Default admin credentials: admin@solis.panel / 12345678 (CHANGE IMMEDIATELY after first login!)

INSERT OR IGNORE INTO user (id, username, password, name, head_image, status, role, mail)
VALUES (
  1,
  'admin@solis.panel',
  'pbkdf2_sha256$10000$a1b2c3d4e5f60718293a4b5c6d7e8f90$c83336c41227a6b0869a15fed128608d7b8cba7f31b8fed2631ab1c1004bfd9d',
  'Administrator',
  '',
  1,
  1,
  'admin@solis.panel'
);

-- Enable public guest browsing tied to admin account by default
INSERT OR IGNORE INTO system_setting (config_name, config_value)
VALUES
  ('panel_public_user_id', '1'),
  ('global_site_setting', '{"title":"Solis-Panel","faviconUrl":"/favicon.svg","icp":"","footerText":"","loginBgUrl":"","isEnableLoginCaptcha":false,"turnstileSiteKey":""}');

-- Default user configuration (panel style & search engines)
INSERT OR IGNORE INTO user_config (user_id, panel_json, search_engine_json)
VALUES (
  1,
  '{"schemaVersion":2,"networkMode":"wan","autoNetworkDetect":false,"lanProbeUrls":[],"showClock":true,"showSearch":true,"showProbe":true,"backgroundBlur":14,"backgroundOpacity":0.85,"backgroundImage":"","backgroundVideo":""}',
  '{"currentId":"google","engines":[{"id":"google","name":"Google","url":"https://www.google.com/search?q=%s","icon":"Search"},{"id":"bing","name":"Bing","url":"https://www.bing.com/search?q=%s","icon":"Globe"},{"id":"github","name":"GitHub","url":"https://github.com/search?q=%s","icon":"Github"},{"id":"duckduckgo","name":"DuckDuckGo","url":"https://duckduckgo.com/?q=%s","icon":"Compass"}]}'
);

-- Starter groups
INSERT OR IGNORE INTO item_icon_group (id, icon, title, only_name, description, sort, public_visit_hide, card_style, user_id)
VALUES
  (1, 'Cloud', '云服务与基础设施', 'cloud-infra', 'Cloudflare 与自托管基础设施服务', 1, 0, '{}', 1),
  (2, 'Code2', '开发者工具', 'dev-tools', '代码托管、文档与日常开发工具', 2, 0, '{}', 1);

-- Starter navigation cards (14 columns matching schema)
INSERT OR IGNORE INTO item_icon (id, card_type, icon_json, title, only_name, url, lan_url, description, open_method, sort, background_color, item_icon_group_id, expand_param, user_id)
VALUES
  (1, 0, '{"itemType":1,"text":"CF","src":"","backgroundColor":"#f97316"}', 'Cloudflare 控制台', 'cf-dash', 'https://dash.cloudflare.com', '', 'Workers、D1、R2、KV 与 DNS 管理', 2, 1, '#f97316', 1, '{}', 1),
  (2, 0, '{"itemType":1,"text":"SL","src":"","backgroundColor":"#38bdf8"}', 'Solis-Panel 仓库', 'solis-panel-repo', 'https://github.com/xwq220/solis-panel', '', 'Cloudflare Workers 轻量全栈导航面板', 2, 1, '#38bdf8', 2, '{}', 1),
  (3, 0, '{"itemType":1,"text":"PM","src":"","backgroundColor":"#10b981"}', 'CF-Server-Monitor', 'cfsm-repo', 'https://github.com/huilang-me/CF-Server-Monitor', '', '服务器监控探针与主题商店参考项目', 2, 2, '#10b981', 1, '{}', 1),
  (4, 0, '{"itemType":1,"text":"GH","src":"","backgroundColor":"#6366f1"}', 'GitHub', 'github', 'https://github.com', '', '代码托管与 CI/CD 工作流', 2, 2, '#6366f1', 2, '{}', 1);

-- Default global theme
INSERT OR IGNORE INTO theme_config (scope, theme_id, theme_source, manifest_url, options_json)
VALUES ('global', 'solis-dawn', 'builtin', '', '{"cardStyle":"detailed","gridCols":"auto","glassBlur":16,"ambientEffect":"aurora","wallpaperPreset":"","wallpaperDim":35}');
