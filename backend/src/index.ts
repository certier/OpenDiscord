import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { timingSafeEqual, randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  ChannelType,
  Client,
  GatewayIntentBits,
  PermissionFlagsBits,
  type Guild,
} from "discord.js";

const token = process.env.DISCORD_BOT_TOKEN;
const apiKey = process.env.OPENDISCORD_API_KEY;
const host = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? "8787");
const oauthClientId = process.env.DISCORD_CLIENT_ID;
const oauthClientSecret = process.env.DISCORD_CLIENT_SECRET;
const oauthRedirectUri = process.env.DISCORD_REDIRECT_URI;
const appRedirectUri = process.env.OPENDISCORD_APP_REDIRECT_URI ?? "opendiscord://oauth/callback";
const oauthStates = new Map<string, number>();
const userSessions = new Map<string, { accessToken: string; user: Record<string, unknown>; expiresAt: number }>();
if (!token) throw new Error("DISCORD_BOT_TOKEN is required");
if (!apiKey || apiKey.length < 32) throw new Error("OPENDISCORD_API_KEY must be at least 32 characters");
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be a valid TCP port");

const discord = new Client({ intents: [GatewayIntentBits.Guilds] });
let ready = false;
const audit: Array<{ id: string; at: string; guildId: string; actor: string; action: string; target: string; result: "success" | "failure" }> = [];
type PendingApproval = { id: string; createdAt: string; expiresAt: number; guildId: string; action: "create_channel" | "create_role"; args: Record<string, string> };
const pendingApprovals = new Map<string, PendingApproval>();
const auditFile = process.env.OPENDISCORD_AUDIT_FILE ?? "./data/audit.jsonl";

discord.once("ready", () => { ready = true; console.info(`Discord bot connected as ${discord.user?.tag ?? "unknown"}`); });
discord.on("error", (error) => console.error("Discord client error", error));

function json(res: ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(JSON.stringify(value));
}
function bearer(req: IncomingMessage): string {
  const header = req.headers.authorization ?? "";
  return header.startsWith("Bearer ") ? header.slice(7) : "";
}
function validUserSession(req: IncomingMessage) {
  const session = userSessions.get(bearer(req));
  if (!session || session.expiresAt <= Date.now()) {
    if (session) userSessions.delete(bearer(req));
    return undefined;
  }
  return session;
}
function authorized(req: IncomingMessage): boolean {
  const header = req.headers.authorization ?? "";
  const supplied = header.startsWith("Bearer ") ? Buffer.from(header.slice(7)) : Buffer.alloc(0);
  const expected = Buffer.from(apiKey!);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk.toString();
    if (raw.length > 32_768) throw new Error("request_too_large");
  }
  if (!raw) return {};
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid_json_object");
  return value as Record<string, unknown>;
}
function str(value: unknown, field: string, max = 100): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error(`invalid_${field}`);
  return value.trim();
}
function record(guildId: string, actor: string, action: string, target: string, result: "success" | "failure" = "success") {
  const event = { id: crypto.randomUUID(), at: new Date().toISOString(), guildId, actor, action, target, result };
  audit.unshift(event);
  if (audit.length > 500) audit.length = 500;
  try { appendFileSync(auditFile, JSON.stringify(event) + String.fromCharCode(10), "utf8"); }
  catch (error) { console.error("Audit persistence failed", error); }
}
function guildOrThrow(id: string): Guild {
  const guild = discord.guilds.cache.get(id);
  if (!guild) throw new Error("guild_not_found_or_bot_not_installed");
  return guild;
}
function requirePermission(guild: Guild, permission: bigint): void {
  if (!guild.members.me?.permissions.has(permission)) throw new Error("bot_missing_required_permission");
}

mkdirSync(dirname(auditFile), { recursive: true });
if (existsSync(auditFile)) {
  const lines = readFileSync(auditFile, "utf8").split(String.fromCharCode(10)).filter(Boolean).slice(-500).reverse();
  for (const line of lines) { try { audit.push(JSON.parse(line) as (typeof audit)[number]); } catch { console.warn("Skipping malformed audit record"); } }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  try {
  if (req.method === "GET" && url.pathname === "/health") return json(res, 200, { status: "ok", discordReady: ready, discordOAuthConfigured: Boolean(oauthClientId && oauthClientSecret && oauthRedirectUri), openCodeConfigured: Boolean(process.env.OPENCODE_BASE_URL) });

  if (req.method === "GET" && url.pathname === "/auth/discord") {
    if (!oauthClientId || !oauthRedirectUri) return json(res, 503, { error: "discord_oauth_not_configured" });
    for (const [key, expiry] of oauthStates) if (expiry <= Date.now()) oauthStates.delete(key);
    for (const [key, session] of userSessions) if (session.expiresAt <= Date.now()) userSessions.delete(key);
    if (oauthStates.size >= 10000 || userSessions.size >= 10000) return json(res, 503, { error: "oauth_capacity_reached" });
    const state = randomBytes(24).toString("base64url");
    oauthStates.set(state, Date.now() + 10 * 60 * 1000);
    const authorize = new URL("https://discord.com/oauth2/authorize");
    authorize.searchParams.set("client_id", oauthClientId);
    authorize.searchParams.set("redirect_uri", oauthRedirectUri);
    authorize.searchParams.set("response_type", "code");
    authorize.searchParams.set("scope", "identify guilds");
    authorize.searchParams.set("state", state);
    res.writeHead(302, { location: authorize.toString(), "cache-control": "no-store" });
    return res.end();
  }

  if (req.method === "GET" && url.pathname === "/auth/discord/callback") {
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const expiry = state ? oauthStates.get(state) : undefined;
    if (!code || !state || !expiry || expiry < Date.now()) return json(res, 400, { error: "invalid_or_expired_oauth_state" });
    oauthStates.delete(state);
    if (!oauthClientId || !oauthClientSecret || !oauthRedirectUri) return json(res, 503, { error: "discord_oauth_not_configured" });
    const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: oauthClientId, client_secret: oauthClientSecret, grant_type: "authorization_code", code, redirect_uri: oauthRedirectUri }),
    });
    if (!tokenResponse.ok) return json(res, 502, { error: "discord_token_exchange_failed" });
    const tokenData = await tokenResponse.json() as { access_token?: string; expires_in?: number };
    if (!tokenData.access_token) return json(res, 502, { error: "discord_access_token_missing" });
    const userResponse = await fetch("https://discord.com/api/users/@me", { headers: { authorization: "Bearer " + tokenData.access_token } });
    if (!userResponse.ok) return json(res, 502, { error: "discord_identity_fetch_failed" });
    const user = await userResponse.json() as Record<string, unknown>;
    const sessionToken = randomBytes(32).toString("base64url");
    userSessions.set(sessionToken, { accessToken: tokenData.access_token, user, expiresAt: Date.now() + Math.min(tokenData.expires_in ?? 3600, 3600) * 1000 });
    const appReturn = new URL(appRedirectUri);
    appReturn.searchParams.set("session", sessionToken);
    res.writeHead(302, { location: appReturn.toString(), "cache-control": "no-store" });
    return res.end();
  }

  if (req.method === "GET" && url.pathname === "/v1/me") {
    const session = validUserSession(req);
    return session ? json(res, 200, { user: session.user }) : json(res, 401, { error: "invalid_or_expired_user_session" });
  }
  if (req.method === "GET" && url.pathname === "/v1/me/guilds") {
    const session = validUserSession(req);
    if (!session) return json(res, 401, { error: "invalid_or_expired_user_session" });
    const response = await fetch("https://discord.com/api/users/@me/guilds", { headers: { authorization: "Bearer " + session.accessToken } });
    if (!response.ok) return json(res, 502, { error: "discord_guild_list_failed" });
    return json(res, 200, { guilds: await response.json() });
  }

  if (!authorized(req)) return json(res, 401, { error: "unauthorized" });

  // Mutations proposed by AI remain inert until the user approves them in the app.
  for (const [id, item] of pendingApprovals) if (item.expiresAt <= Date.now()) pendingApprovals.delete(id);
  if (req.method === "GET" && url.pathname === "/v1/approvals") {
    return json(res, 200, { approvals: [...pendingApprovals.values()].map(({ expiresAt, ...item }) => ({ ...item, expiresAt: new Date(expiresAt).toISOString() })) });
  }
  const approvalRoute = url.pathname.match(new RegExp("^/v1/approvals/([a-f0-9-]+)/(approve|reject)$"));
  if (req.method === "POST" && approvalRoute) {
    if (!ready) return json(res, 503, { error: "discord_not_ready" });
    const approval = pendingApprovals.get(approvalRoute[1]!);
    if (!approval || approval.expiresAt <= Date.now()) { pendingApprovals.delete(approvalRoute[1]!); return json(res, 404, { error: "approval_not_found_or_expired" }); }
    pendingApprovals.delete(approval.id);
    if (approvalRoute[2] === "reject") { record(approval.guildId, "user", "approval.rejected", approval.id); return json(res, 200, { rejected: true, id: approval.id }); }
    const guild = guildOrThrow(approval.guildId);
    if (approval.action === "create_channel") {
      requirePermission(guild, PermissionFlagsBits.ManageChannels);
      const name = str(approval.args.name, "name", 100);
      const kind = approval.args.kind === "voice" ? ChannelType.GuildVoice : approval.args.kind === "category" ? ChannelType.GuildCategory : approval.args.kind === "text" ? ChannelType.GuildText : null;
      if (kind === null) return json(res, 400, { error: "invalid_channel_kind" });
      const parentId = approval.args.parentId || undefined;
      if (parentId) { const parent = await guild.channels.fetch(parentId); if (!parent || parent.type !== ChannelType.GuildCategory || kind === ChannelType.GuildCategory) return json(res, 400, { error: "invalid_parent_category" }); }
      const channel = await guild.channels.create({ name, type: kind, ...(parentId ? { parent: parentId } : {}), reason: "User-approved OpenDiscord agent proposal" });
      record(guild.id, "user", "channel.create", channel.id);
      return json(res, 200, { approved: true, created: { id: channel.id, name: channel.name, type: channel.type } });
    }
    if (approval.action === "create_role") {
      requirePermission(guild, PermissionFlagsBits.ManageRoles);
      const role = await guild.roles.create({ name: str(approval.args.name, "name", 100), reason: "User-approved OpenDiscord agent proposal" });
      record(guild.id, "user", "role.create", role.id);
      return json(res, 200, { approved: true, created: { id: role.id, name: role.name, permissions: role.permissions.bitfield.toString() } });
    }
    return json(res, 400, { error: "unsupported_approval_action" });
  }

  if (url.pathname === "/mcp") {
    if (req.method !== "POST") {
      res.writeHead(405, { "content-type": "application/json" });
      return res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: "Use POST for MCP requests." }, id: null }));
    }
    if (!ready) return json(res, 503, { error: "discord_not_ready" });
    const rpc = await body(req);
    const id = rpc.id ?? null;
    const method = rpc.method;
    const params = (rpc.params && typeof rpc.params === "object" ? rpc.params : {}) as Record<string, unknown>;
    if (method === "notifications/initialized" || method === "notifications/cancelled") {
      res.writeHead(202, { "cache-control": "no-store" });
      return res.end();
    }
    if (method === "initialize") {
      return json(res, 200, {
        jsonrpc: "2.0", id,
        result: {
          protocolVersion: "2025-11-25",
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "opendiscord", version: "0.2.0" },
          instructions: "OpenDiscord manages Discord guilds through the installed bot. Inspect first. Only act in guilds the bot is installed in. Never claim an action succeeded unless the tool result confirms it.",
        },
      });
    }
    if (method === "ping") return json(res, 200, { jsonrpc: "2.0", id, result: {} });
    if (method === "tools/list") {
      return json(res, 200, {
        jsonrpc: "2.0", id,
        result: { tools: [
          { name: "list_servers", description: "List Discord servers where the OpenDiscord bot is installed, including its permissions.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
          { name: "inspect_server", description: "Read a server's channels and roles before planning changes.", inputSchema: { type: "object", properties: { guildId: { type: "string", description: "Discord guild ID" } }, required: ["guildId"], additionalProperties: false } },
          { name: "create_channel", description: "Create a text, voice, or category channel in a bot-connected server. Creates an approval proposal; the user must approve it in the app before execution. The bot must have Manage Channels.", inputSchema: { type: "object", properties: { guildId: { type: "string" }, name: { type: "string", minLength: 1, maxLength: 100 }, kind: { type: "string", enum: ["text", "voice", "category"] }, parentId: { type: "string", description: "Optional category ID for a text or voice channel" } }, required: ["guildId", "name", "kind"], additionalProperties: false } },
          { name: "create_role", description: "Create a basic role in a bot-connected server. Creates an approval proposal; the user must approve it in the app before execution. Does not grant any permissions. The bot must have Manage Roles.", inputSchema: { type: "object", properties: { guildId: { type: "string" }, name: { type: "string", minLength: 1, maxLength: 100 } }, required: ["guildId", "name"], additionalProperties: false } },
          { name: "get_server_activity", description: "Read recent OpenDiscord action events for one server.", inputSchema: { type: "object", properties: { guildId: { type: "string" } }, required: ["guildId"], additionalProperties: false } },
        ] },
      });
    }
    if (method === "tools/call") {
      const name = typeof params.name === "string" ? params.name : "";
      const args = (params.arguments && typeof params.arguments === "object" ? params.arguments : {}) as Record<string, unknown>;
      try {
        let result: unknown;
        if (name === "list_servers") {
          result = [...discord.guilds.cache.values()].map(g => ({
            id: g.id, name: g.name, memberCount: g.memberCount,
            permissions: {
              viewChannels: g.members.me?.permissions.has(PermissionFlagsBits.ViewChannel) ?? false,
              manageChannels: g.members.me?.permissions.has(PermissionFlagsBits.ManageChannels) ?? false,
              manageRoles: g.members.me?.permissions.has(PermissionFlagsBits.ManageRoles) ?? false,
            },
          }));
        } else if (name === "inspect_server") {
          const g = guildOrThrow(str(args.guildId, "guild_id", 20));
          const [channels, roles] = await Promise.all([g.channels.fetch(), g.roles.fetch()]);
          result = {
            guild: { id: g.id, name: g.name, memberCount: g.memberCount },
            channels: [...channels.values()].filter(Boolean).map(ch => ({ id: ch!.id, name: ch!.name, type: ch!.type, parentId: "parentId" in ch! ? ch!.parentId : null, position: ch!.position })),
            roles: [...roles.values()].map(role => ({ id: role.id, name: role.name, position: role.position, managed: role.managed, permissions: role.permissions.bitfield.toString() })),
          };
        } else if (name === "create_channel") {
          const g = guildOrThrow(str(args.guildId, "guild_id", 20));
          const channelName = str(args.name, "name", 100);
          const kind = args.kind === "voice" ? "voice" : args.kind === "category" ? "category" : args.kind === "text" ? "text" : null;
          if (!kind) throw new Error("invalid_channel_kind");
          const parentId = typeof args.parentId === "string" ? args.parentId : "";
          const id = randomBytes(16).toString("hex");
          pendingApprovals.set(id, { id, createdAt: new Date().toISOString(), expiresAt: Date.now() + 300000, guildId: g.id, action: "create_channel", args: { name: channelName, kind, parentId } });
          result = { proposed: true, approvalId: id, expiresInSeconds: 300, action: "create_channel", guild: g.name, name: channelName, kind, parentId: parentId || null, message: "Waiting for explicit user approval in the OpenDiscord app. No changes have been made." };
        } else if (name === "create_role") {
          const g = guildOrThrow(str(args.guildId, "guild_id", 20));
          const roleName = str(args.name, "name", 100);
          const id = randomBytes(16).toString("hex");
          pendingApprovals.set(id, { id, createdAt: new Date().toISOString(), expiresAt: Date.now() + 300000, guildId: g.id, action: "create_role", args: { name: roleName } });
          result = { proposed: true, approvalId: id, expiresInSeconds: 300, action: "create_role", guild: g.name, name: roleName, message: "Waiting for explicit user approval in the OpenDiscord app. No changes have been made." };
        } else if (name === "get_server_activity") {
          const guildId = str(args.guildId, "guild_id", 20);
          result = audit.filter(event => event.guildId === guildId).slice(0, 100);
        } else {
          return json(res, 200, { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "Unknown OpenDiscord tool." }], isError: true } });
        }
        return json(res, 200, { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result, isError: false } });
      } catch (error) {
        const message = error instanceof Error ? error.message : "tool_failed";
        return json(res, 200, { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: message }], isError: true } });
      }
    }
    return json(res, 200, { jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
  }

  if (!ready) return json(res, 503, { error: "discord_not_ready" });


    if (req.method === "GET" && url.pathname === "/v1/audit") return json(res, 200, { events: audit.slice(0, 200) });

    if (req.method === "GET" && url.pathname === "/v1/guilds") {
      const guilds = [...discord.guilds.cache.values()].map(g => ({
        id: g.id, name: g.name, iconUrl: g.iconURL(), memberCount: g.memberCount, ownerId: g.ownerId,
        botPermissions: {
          viewChannels: g.members.me?.permissions.has(PermissionFlagsBits.ViewChannel) ?? false,
          manageChannels: g.members.me?.permissions.has(PermissionFlagsBits.ManageChannels) ?? false,
          manageRoles: g.members.me?.permissions.has(PermissionFlagsBits.ManageRoles) ?? false,
          manageMessages: g.members.me?.permissions.has(PermissionFlagsBits.ManageMessages) ?? false,
        },
      }));
      return json(res, 200, { guilds });
    }

    const structure = url.pathname.match(/^\/v1\/guilds\/([0-9]{17,20})\/structure$/);
    if (req.method === "GET" && structure) {
      const g = guildOrThrow(structure[1]!);
      const [channels, roles] = await Promise.all([g.channels.fetch(), g.roles.fetch()]);
      return json(res, 200, {
        guild: { id: g.id, name: g.name, memberCount: g.memberCount },
        channels: [...channels.values()].filter(Boolean).map(c => ({ id: c!.id, name: c!.name, type: c!.type, parentId: "parentId" in c! ? c!.parentId : null, position: c!.position })),
        roles: [...roles.values()].map(r => ({ id: r.id, name: r.name, color: r.hexColor, position: r.position, managed: r.managed, permissions: r.permissions.bitfield.toString() })),
      });
    }

    const channelCreate = url.pathname.match(/^\/v1\/guilds\/([0-9]{17,20})\/channels$/);
    if (req.method === "POST" && channelCreate) {
      const g = guildOrThrow(channelCreate[1]!); requirePermission(g, PermissionFlagsBits.ManageChannels);
      const b = await body(req); const name = str(b.name, "name", 100);
      const kind = b.kind === "voice" ? ChannelType.GuildVoice : b.kind === "category" ? ChannelType.GuildCategory : b.kind === "text" ? ChannelType.GuildText : null;
      if (kind === null) return json(res, 400, { error: "invalid_channel_kind" });
      const parent = typeof b.parentId === "string" ? b.parentId : undefined;
      if (parent) {
        const parentChannel = await g.channels.fetch(parent);
        if (!parentChannel || parentChannel.type !== ChannelType.GuildCategory || kind === ChannelType.GuildCategory) return json(res, 400, { error: "invalid_parent_category" });
      }
      const created = await g.channels.create({ name, type: kind, ...(parent && kind !== ChannelType.GuildCategory ? { parent } : {}) });
      record(g.id, "api-key", "channel.create", created.id);
      return json(res, 201, { channel: { id: created.id, name: created.name, type: created.type, parentId: "parentId" in created ? created.parentId : null } });
    }

    const channelDelete = url.pathname.match(/^\/v1\/guilds\/([0-9]{17,20})\/channels\/([0-9]{17,20})$/);
    if (req.method === "DELETE" && channelDelete) {
      if (req.headers["x-opendiscord-confirm"] !== "DELETE") return json(res, 428, { error: "explicit_confirmation_required", confirmationHeader: "X-OpenDiscord-Confirm: DELETE" });
      const g = guildOrThrow(channelDelete[1]!); requirePermission(g, PermissionFlagsBits.ManageChannels);
      const channel = await g.channels.fetch(channelDelete[2]!);
      if (!channel) return json(res, 404, { error: "channel_not_found" });
      const target = channel.id; await channel.delete("OpenDiscord approved channel deletion");
      record(g.id, "api-key", "channel.delete", target);
      return json(res, 200, { deleted: target });
    }

    const roleCreate = url.pathname.match(/^\/v1\/guilds\/([0-9]{17,20})\/roles$/);
    if (req.method === "POST" && roleCreate) {
      const g = guildOrThrow(roleCreate[1]!); requirePermission(g, PermissionFlagsBits.ManageRoles);
      const b = await body(req); const name = str(b.name, "name", 100);
      const role = await g.roles.create({ name, reason: "OpenDiscord role creation" });
      record(g.id, "api-key", "role.create", role.id);
      return json(res, 201, { role: { id: role.id, name: role.name, color: role.hexColor, position: role.position } });
    }

    const roleDelete = url.pathname.match(/^\/v1\/guilds\/([0-9]{17,20})\/roles\/([0-9]{17,20})$/);
    if (req.method === "DELETE" && roleDelete) {
      if (req.headers["x-opendiscord-confirm"] !== "DELETE") return json(res, 428, { error: "explicit_confirmation_required", confirmationHeader: "X-OpenDiscord-Confirm: DELETE" });
      const g = guildOrThrow(roleDelete[1]!); requirePermission(g, PermissionFlagsBits.ManageRoles);
      const role = await g.roles.fetch(roleDelete[2]!);
      if (!role) return json(res, 404, { error: "role_not_found" });
      if (role.managed || role.id === g.id) return json(res, 403, { error: "managed_or_everyone_role_cannot_be_deleted" });
      await role.delete("OpenDiscord approved role deletion");
      record(g.id, "api-key", "role.delete", role.id);
      return json(res, 200, { deleted: role.id });
    }

    const logs = url.pathname.match(/^\/v1\/guilds\/([0-9]{17,20})\/audit$/);
    if (req.method === "GET" && logs) return json(res, 200, { events: audit.filter(e => e.guildId === logs[1] ).slice(0, 100) });
    if (url.pathname === "/v1/opencode/sessions" && (req.method === "GET" || req.method === "POST")) {
      const base = process.env.OPENCODE_BASE_URL?.replace(/\/+$/, "");
      if (!base) return json(res, 503, { error: "opencode_not_configured" });
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (process.env.OPENCODE_PASSWORD) headers.authorization = "Basic " + Buffer.from("opencode:" + process.env.OPENCODE_PASSWORD).toString("base64");
      const payload = req.method === "POST" ? await body(req) : undefined;
      const upstream = await fetch(base + "/session", { method: req.method, headers, ...(payload ? { body: JSON.stringify(payload) } : {}) });
      const data = await upstream.text();
      res.writeHead(upstream.status, { "content-type": upstream.headers.get("content-type") ?? "application/json", "cache-control": "no-store" });
      return res.end(data);
    }
    const opencodeMessage = url.pathname.match(/^\/v1\/opencode\/sessions\/([a-zA-Z0-9_-]+)\/message$/);
    if (req.method === "POST" && opencodeMessage) {
      const base = process.env.OPENCODE_BASE_URL?.replace(/\/+$/, "");
      if (!base) return json(res, 503, { error: "opencode_not_configured" });
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (process.env.OPENCODE_PASSWORD) headers.authorization = "Basic " + Buffer.from("opencode:" + process.env.OPENCODE_PASSWORD).toString("base64");
      const payload = await body(req);
      const upstream = await fetch(base + "/session/" + encodeURIComponent(opencodeMessage[1]!) + "/message", { method: "POST", headers, body: JSON.stringify(payload) });
      const data = await upstream.text();
      res.writeHead(upstream.status, { "content-type": upstream.headers.get("content-type") ?? "application/json", "cache-control": "no-store" });
      return res.end(data);
    }
    return json(res, 404, { error: "not_found" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "internal_error";
    const status = message.startsWith("invalid_") ? 400 : message === "guild_not_found_or_bot_not_installed" ? 404 : message === "bot_missing_required_permission" ? 403 : 502;
    console.error("OpenDiscord request failed", message);
    return json(res, status, { error: message });
  }
});

await discord.login(token);
server.listen(port, host, () => console.info(`OpenDiscord API listening on http://${host}:${port}`));
function shutdown() { server.close(); discord.destroy(); }
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
