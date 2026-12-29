import { Hono } from 'hono'
import type { AppVariables, Env } from '../env'
import { fetchProbeSnapshot } from '../lib/probeAdapter'
import { requireOpenApiToken } from '../middleware/auth'

type HonoEnv = { Bindings: Env; Variables: AppVariables }

/**
 * Lightweight Remote MCP Server (Model Context Protocol - JSON-RPC 2.0 Streamable HTTP).
 * Allows AI clients (Claude Desktop, Cursor, Antigravity, etc.) to manage Sun-Panel CF
 * groups, navigation cards, and query CF-Server-Monitor probe telemetry directly using
 * the user's OpenAPI token (`Authorization: Bearer sp_...`).
 */

export const mcpRoutes = new Hono<HonoEnv>()

interface JsonRpcRequest {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

const MCP_TOOLS = [
  {
    name: 'list_groups',
    description: 'List all navigation card groups for the authenticated Sun-Panel CF user.',
    inputSchema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'list_cards',
    description: 'List navigation cards, optionally filtered by groupId or search keyword.',
    inputSchema: {
      type: 'object',
      properties: {
        groupId: { type: 'number', description: 'Optional group ID to filter by' },
        keyword: { type: 'string', description: 'Optional keyword to match title, url, or description' },
      },
      required: [],
    },
  },
  {
    name: 'create_group',
    description: 'Create a new navigation group.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Group title' },
        description: { type: 'string', description: 'Optional description' },
        publicVisitHide: { type: 'boolean', description: 'Hide this group in guest mode' },
      },
      required: ['title'],
    },
  },
  {
    name: 'create_card',
    description: 'Add a new navigation card to a group.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Card title' },
        url: { type: 'string', description: 'External WAN URL' },
        lanUrl: { type: 'string', description: 'Optional internal LAN URL' },
        description: { type: 'string', description: 'Optional short description' },
        itemIconGroupId: { type: 'number', description: 'Target group ID' },
        backgroundColor: { type: 'string', description: 'Hex accent color e.g. #38bdf8' },
      },
      required: ['title', 'url', 'itemIconGroupId'],
    },
  },
  {
    name: 'delete_card',
    description: 'Delete a navigation card by ID.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'number', description: 'Card ID to delete' },
      },
      required: ['id'],
    },
  },
  {
    name: 'get_probe_status',
    description: 'Fetch live CF-Server-Monitor server summary and node metrics.',
    inputSchema: {
      type: 'object',
      properties: {
        refresh: { type: 'boolean', description: 'Force refresh bypassing cache' },
      },
      required: [],
    },
  },
]

function rpcResult(id: string | number | null | undefined, result: unknown) {
  return { jsonrpc: '2.0', id: id ?? null, result }
}

function rpcError(id: string | number | null | undefined, code: number, message: string) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } }
}

mcpRoutes.get('/', (c) =>
  c.json({
    name: 'sun-panel-cf-mcp',
    version: c.env.APP_VERSION || '1.2.0-cf',
    protocol: 'MCP Streamable HTTP (JSON-RPC 2.0)',
    auth: 'Authorization: Bearer <OpenAPI Token>',
    tools: MCP_TOOLS.map((t) => t.name),
  }),
)

mcpRoutes.post('/', requireOpenApiToken, async (c) => {
  const u = c.get('user')!
  let body: JsonRpcRequest
  try {
    body = (await c.req.json()) as JsonRpcRequest
  } catch {
    return c.json(rpcError(null, -32700, 'Parse error'), 400)
  }

  const { id, method, params = {} } = body

  if (method === 'initialize') {
    return c.json(
      rpcResult(id, {
        protocolVersion: '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: {
          name: 'sun-panel-cf',
          version: c.env.APP_VERSION || '1.2.0-cf',
        },
      }),
    )
  }

  if (method === 'notifications/initialized' || method === 'ping') {
    return c.json(rpcResult(id, {}))
  }

  if (method === 'tools/list') {
    return c.json(rpcResult(id, { tools: MCP_TOOLS }))
  }

  if (method === 'tools/call') {
    const toolName = String(params.name || '')
    const args = (params.arguments && typeof params.arguments === 'object'
      ? params.arguments
      : {}) as Record<string, unknown>

    try {
      let data: unknown
      if (toolName === 'list_groups') {
        const { results } = await c.env.DB.prepare(
          'SELECT id, title, description, sort, public_visit_hide FROM item_icon_group WHERE user_id = ? ORDER BY sort ASC',
        )
          .bind(u.id)
          .all()
        data = results || []
      } else if (toolName === 'list_cards') {
        const groupId = args.groupId ? Number(args.groupId) : 0
        const keyword = String(args.keyword || '').trim().toLowerCase()
        const { results } = groupId
          ? await c.env.DB.prepare(
              'SELECT id, title, url, lan_url, description, item_icon_group_id, sort FROM item_icon WHERE user_id = ? AND item_icon_group_id = ? ORDER BY sort ASC',
            )
              .bind(u.id, groupId)
              .all<Record<string, unknown>>()
          : await c.env.DB.prepare(
              'SELECT id, title, url, lan_url, description, item_icon_group_id, sort FROM item_icon WHERE user_id = ? ORDER BY item_icon_group_id ASC, sort ASC',
            )
              .bind(u.id)
              .all<Record<string, unknown>>()
        const list = results || []
        data = keyword
          ? list.filter((r) =>
              `${r.title} ${r.url} ${r.lan_url} ${r.description}`.toLowerCase().includes(keyword),
            )
          : list
      } else if (toolName === 'create_group') {
        const title = String(args.title || '').trim()
        if (!title) throw new Error('title is required')
        const ins = await c.env.DB.prepare(
          'INSERT INTO item_icon_group (title, description, public_visit_hide, user_id) VALUES (?, ?, ?, ?)',
        )
          .bind(title, String(args.description || ''), args.publicVisitHide ? 1 : 0, u.id)
          .run()
        data = { id: Number(ins.meta.last_row_id), title }
      } else if (toolName === 'create_card') {
        const title = String(args.title || '').trim()
        const url = String(args.url || '').trim()
        const groupId = Number(args.itemIconGroupId || 0)
        if (!title || !groupId) throw new Error('title and itemIconGroupId are required')
        const bg = String(args.backgroundColor || '#38bdf8')
        const ins = await c.env.DB.prepare(
          `INSERT INTO item_icon (card_type, icon_json, title, url, lan_url, description, open_method, background_color, item_icon_group_id, user_id)
           VALUES (0, ?, ?, ?, ?, ?, 2, ?, ?, ?)`,
        )
          .bind(
            JSON.stringify({ itemType: 1, text: title.slice(0, 2).toUpperCase(), backgroundColor: bg }),
            title,
            url,
            String(args.lanUrl || ''),
            String(args.description || ''),
            bg,
            groupId,
            u.id,
          )
          .run()
        data = { id: Number(ins.meta.last_row_id), title, url, itemIconGroupId: groupId }
      } else if (toolName === 'delete_card') {
        const cardId = Number(args.id || 0)
        if (!cardId) throw new Error('id is required')
        await c.env.DB.prepare('DELETE FROM item_icon WHERE id = ? AND user_id = ?')
          .bind(cardId, u.id)
          .run()
        data = { deleted: true, id: cardId }
      } else if (toolName === 'get_probe_status') {
        data = await fetchProbeSnapshot(c.env, Boolean(args.refresh))
      } else {
        return c.json(rpcError(id, -32601, `Unknown tool: ${toolName}`), 200)
      }

      return c.json(
        rpcResult(id, {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        }),
      )
    } catch (e) {
      return c.json(
        rpcResult(id, {
          isError: true,
          content: [{ type: 'text', text: e instanceof Error ? e.message : 'Tool execution error' }],
        }),
      )
    }
  }

  return c.json(rpcError(id, -32601, `Method not found: ${method}`), 200)
})
