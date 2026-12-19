import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { timingSafeEqual, randomBytes } from "node:crypto";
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
  audit.unshift({ id: crypto.randomUUID(), at: new Date().toISOString(), guildId, actor, action, target, result });
  if (audit.length > 500) audit.length = 500;
}
function guildOrThrow(id: string): Guild {
  const guild = discord.guilds.cache.get(id);
  if (!guild) throw new Error("guild_not_found_or_bot_not_installed");
  return guild;
}
function requirePermission(guild: Guild, permission: bigint): void {
  if (!guild.members.me?.permissions.has(permission)) throw new Error("bot_missing_required_permission");
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  try {
  if (req.method === "GET" && url.pathname === "/health") return json(res, 200, { status: "ok", discordReady: ready, discordOAuthConfigured: Boolean(oauthClientId && oauthClientSecret && oauthRedirectUri), openCodeConfigured: Boolean(process.env.OPENCODE_BASE_URL) });

  if (req.method === "GET" && url.pathname === "/auth/discord") {
    if (!oauthClientId || !oauthRedirectUri) return json(res, 503, { error: "discord_oauth_not_configured" });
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
  if (!ready) return json(res, 503, { error: "discord_not_ready" });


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
      const kind = b.kind === "voice" ? ChannelType.GuildVoice : b.kind === "category" ? ChannelType.GuildCategory : ChannelType.GuildText;
      const parent = typeof b.parentId === "string" ? b.parentId : undefined;
      if (parent && !g.channels.cache.has(parent)) return json(res, 400, { error: "parent_category_not_found" });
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
