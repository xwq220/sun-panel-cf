import type { Env } from '../env'
import { hashPassword, resolveJwtSecret } from './crypto'

/**
 * Versioned zero-CLI D1 auto-migration & seed engine.
 * Safe for Cloudflare Dashboard Git deployments: existing users upgrading to newer
 * versions automatically run incremental schema migrations on first cold start.
 */

let dbInitialized = false
let initPromise: Promise<void> | null = null

export const DEFAULT_ADMIN_HASH =
  'pbkdf2_sha256$10000$a1b2c3d4e5f60718293a4b5c6d7e8f90$c83336c41227a6b0869a15fed128608d7b8cba7f31b8fed2631ab1c1004bfd9d'

const CURRENT_SCHEMA_VERSION = 2

const V1_INITIAL_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS user (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    head_image TEXT NOT NULL DEFAULT '',
    status INTEGER NOT NULL DEFAULT 1,
    role INTEGER NOT NULL DEFAULT 2,
    mail TEXT NOT NULL DEFAULT '',
    referral_code TEXT NOT NULL DEFAULT '',
    token TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_user_username ON user(username)`,
  `CREATE INDEX IF NOT EXISTS idx_user_token ON user(token)`,
  `CREATE TABLE IF NOT EXISTS item_icon_group (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_group_user_sort ON item_icon_group(user_id, sort)`,
  `CREATE TABLE IF NOT EXISTS item_icon (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    card_type INTEGER NOT NULL DEFAULT 0,
    icon_json TEXT NOT NULL DEFAULT '{}',
    title TEXT NOT NULL,
    only_name TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT '',
    lan_url TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    open_method INTEGER NOT NULL DEFAULT 2,
    sort INTEGER NOT NULL DEFAULT 0,
    background_color TEXT NOT NULL DEFAULT '',
    item_icon_group_id INTEGER NOT NULL,
    expand_param TEXT NOT NULL DEFAULT '{}',
    user_id INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
    FOREIGN KEY (item_icon_group_id) REFERENCES item_icon_group(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_icon_group_sort ON item_icon(user_id, item_icon_group_id, sort)`,
  `CREATE TABLE IF NOT EXISTS user_config (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    panel_json TEXT NOT NULL DEFAULT '{}',
    search_engine_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
    FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS module_config (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    value_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
    UNIQUE(user_id, name),
    FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS file (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    src TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    file_name TEXT NOT NULL,
    type INTEGER NOT NULL DEFAULT 2,
    ext TEXT NOT NULL DEFAULT '',
    size INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
    FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_file_user ON file(user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS system_setting (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    config_name TEXT NOT NULL UNIQUE,
    config_value TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE TABLE IF NOT EXISTS notice (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    display_type INTEGER NOT NULL DEFAULT 2,
    one_read INTEGER NOT NULL DEFAULT 1,
    url TEXT NOT NULL DEFAULT '',
    is_login INTEGER NOT NULL DEFAULT 0,
    user_id INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE TABLE IF NOT EXISTS open_api_token (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL UNIQUE,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
    FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS theme_config (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope TEXT NOT NULL UNIQUE,
    theme_id TEXT NOT NULL DEFAULT 'aurora-glass',
    theme_source TEXT NOT NULL DEFAULT 'builtin',
    manifest_url TEXT NOT NULL DEFAULT '',
    options_json TEXT NOT NULL DEFAULT '{}',
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
]

async function hasColumn(db: D1Database, table: string, column: string): Promise<boolean> {
  const { results } = await db
    .prepare(`PRAGMA table_info(${table})`)
    .all<{ name: string }>()
    .catch(() => ({ results: [] as Array<{ name: string }> }))
  return (results || []).some((col) => col.name === column)
}

interface MigrationStep {
  version: number
  name: string
  up: (db: D1Database) => Promise<void>
}

const MIGRATIONS: MigrationStep[] = [
  {
    version: 1,
    name: '0001_initial',
    async up(db) {
      await db.batch(V1_INITIAL_STATEMENTS.map((sql) => db.prepare(sql)))
    },
  },
  {
    version: 2,
    name: '0002_v2_enhancements',
    async up(db) {
      await db.batch([
        db.prepare(`CREATE TABLE IF NOT EXISTS revoked_token (
          token_hash TEXT PRIMARY KEY,
          expires_at INTEGER NOT NULL
        )`),
        db.prepare(`CREATE INDEX IF NOT EXISTS idx_revoked_token_exp ON revoked_token(expires_at)`),
        db.prepare(`CREATE TABLE IF NOT EXISTS login_attempt (
          attempt_key TEXT PRIMARY KEY,
          fail_count INTEGER NOT NULL DEFAULT 0,
          locked_until INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL DEFAULT (unixepoch())
        )`),
        db.prepare(`CREATE TABLE IF NOT EXISTS custom_snippet (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'css',
          content TEXT NOT NULL DEFAULT '',
          enabled INTEGER NOT NULL DEFAULT 1,
          sort INTEGER NOT NULL DEFAULT 0,
          user_id INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL DEFAULT (unixepoch()),
          updated_at INTEGER NOT NULL DEFAULT (unixepoch())
        )`),
      ])

      if (!(await hasColumn(db, 'user', 'token_version'))) {
        await db.prepare('ALTER TABLE user ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1').run()
      }
      if (!(await hasColumn(db, 'file', 'is_public'))) {
        await db.prepare('ALTER TABLE file ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0').run()
      }
    },
  },
]

async function runDatabaseInit(env: Env): Promise<void> {
  if (!env.DB) return

  // Ensure migration tracking table exists
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL DEFAULT (unixepoch())
    )`,
  ).run()

  // Fast-path check: inspect current applied schema version
  const latest = await env.DB.prepare('SELECT MAX(version) AS ver FROM schema_migrations')
    .first<{ ver: number | null }>()
    .catch(() => ({ ver: null }))

  const currentVersion = latest?.ver ?? 0

  if (currentVersion < CURRENT_SCHEMA_VERSION) {
    for (const migration of MIGRATIONS) {
      if (migration.version > currentVersion) {
        await migration.up(env.DB)
        await env.DB.prepare(
          'INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (?, ?)',
        )
          .bind(migration.version, migration.name)
          .run()
      }
    }
  }

  // Seed default admin account & starter cards only if user table is empty
  const userCount = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM user')
    .first<{ cnt: number }>()
    .catch(() => ({ cnt: 0 }))

  if (!userCount || userCount.cnt === 0) {
    const adminUsername = (env.ADMIN_USERNAME || 'admin@solis.panel').trim() || 'admin@solis.panel'
    const customPassword = (env.ADMIN_PASSWORD || '').trim()
    const passwordHash = customPassword ? await hashPassword(customPassword) : DEFAULT_ADMIN_HASH

    await env.DB.batch([
      env.DB.prepare(
        `INSERT OR IGNORE INTO user (id, username, password, name, head_image, status, role, mail, token_version)
         VALUES (1, ?, ?, 'Administrator', '', 1, 1, ?, 1)`,
      ).bind(adminUsername, passwordHash, adminUsername),
      env.DB.prepare(
        `INSERT OR IGNORE INTO system_setting (config_name, config_value) VALUES ('panel_public_user_id', '1')`,
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO system_setting (config_name, config_value)
         VALUES ('global_site_setting', ?)`,
      ).bind(
        JSON.stringify({
          title: env.APP_NAME || 'Solis-Panel',
          faviconUrl: '/favicon.svg',
          icp: '',
          footerText: '',
          loginBgUrl: '',
          isEnableLoginCaptcha: false,
          turnstileSiteKey: '',
        }),
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO user_config (user_id, panel_json, search_engine_json) VALUES (1, ?, ?)`,
      ).bind(
        JSON.stringify({
          schemaVersion: 2,
          networkMode: 'wan',
          autoNetworkDetect: false,
          lanProbeUrls: [],
          showClock: true,
          showSearch: true,
          showProbe: true,
          backgroundBlur: 14,
          backgroundOpacity: 0.85,
          backgroundImage: '',
          backgroundVideo: '',
        }),
        JSON.stringify({
          currentId: 'google',
          engines: [
            { id: 'google', name: 'Google', url: 'https://www.google.com/search?q=%s', icon: 'Search' },
            { id: 'bing', name: 'Bing', url: 'https://www.bing.com/search?q=%s', icon: 'Globe' },
            { id: 'github', name: 'GitHub', url: 'https://github.com/search?q=%s', icon: 'Github' },
            { id: 'duckduckgo', name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s', icon: 'Compass' },
          ],
        }),
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO item_icon_group (id, icon, title, only_name, description, sort, public_visit_hide, card_style, user_id)
         VALUES (1, 'Cloud', '云服务与基础设施', 'cloud-infra', 'Cloudflare 与自托管基础设施服务', 1, 0, '{}', 1)`,
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO item_icon_group (id, icon, title, only_name, description, sort, public_visit_hide, card_style, user_id)
         VALUES (2, 'Code2', '开发者工具', 'dev-tools', '代码托管、文档与日常开发工具', 2, 0, '{}', 1)`,
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO item_icon (id, card_type, icon_json, title, only_name, url, lan_url, description, open_method, sort, background_color, item_icon_group_id, expand_param, user_id)
         VALUES (1, 0, '{"itemType":1,"text":"CF","src":"","backgroundColor":"#f97316"}', 'Cloudflare 控制台', 'cf-dash', 'https://dash.cloudflare.com', '', 'Workers、D1、R2、KV 与 DNS 管理', 2, 1, '#f97316', 1, '{"cardSize":"1x1"}', 1)`,
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO item_icon (id, card_type, icon_json, title, only_name, url, lan_url, description, open_method, sort, background_color, item_icon_group_id, expand_param, user_id)
         VALUES (2, 0, '{"itemType":1,"text":"SL","src":"","backgroundColor":"#38bdf8"}', 'Solis-Panel 仓库', 'solis-panel-repo', 'https://github.com/xwq220/solis-panel', '', 'Cloudflare Workers 轻量全栈导航面板', 2, 1, '#38bdf8', 2, '{"cardSize":"1x1"}', 1)`,
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO item_icon (id, card_type, icon_json, title, only_name, url, lan_url, description, open_method, sort, background_color, item_icon_group_id, expand_param, user_id)
         VALUES (3, 0, '{"itemType":1,"text":"PM","src":"","backgroundColor":"#10b981"}', 'CF-Server-Monitor', 'cfsm-repo', 'https://github.com/huilang-me/CF-Server-Monitor', '', '服务器监控探针与主题商店参考项目', 2, 2, '#10b981', 1, '{"cardSize":"1x1"}', 1)`,
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO item_icon (id, card_type, icon_json, title, only_name, url, lan_url, description, open_method, sort, background_color, item_icon_group_id, expand_param, user_id)
         VALUES (4, 0, '{"itemType":1,"text":"GH","src":"","backgroundColor":"#6366f1"}', 'GitHub', 'github', 'https://github.com', '', '代码托管与 CI/CD 工作流', 2, 2, '#6366f1', 2, '{"cardSize":"1x1"}', 1)`,
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO theme_config (scope, theme_id, theme_source, manifest_url, options_json)
         VALUES ('global', 'solis-dawn', 'builtin', '', '{"cardStyle":"detailed","gridCols":"auto","glassBlur":16,"ambientEffect":"aurora","wallpaperPreset":"","wallpaperDim":35}')`,
      ),
    ])
  }

  // Ensure a strong random JWT secret exists if env.JWT_SECRET was not configured
  await resolveJwtSecret(env)

  dbInitialized = true
}

/**
 * Ensures the D1 schema migrations & starter seed data are up-to-date on first request.
 */
export async function ensureDatabaseInitialized(env: Env): Promise<void> {
  if (dbInitialized) return
  if (!initPromise) {
    initPromise = runDatabaseInit(env).catch((err) => {
      initPromise = null
      throw err
    })
  }
  await initPromise
}
