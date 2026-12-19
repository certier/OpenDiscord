import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Client, GatewayIntentBits, PermissionFlagsBits } from "discord.js";

const token = process.env.DISCORD_BOT_TOKEN;
const apiKey = process.env.OPENDISCORD_API_KEY;
const host = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? "8787");

if (!token) throw new Error("DISCORD_BOT_TOKEN is required");
if (!apiKey || apiKey.length < 32) {
  throw new Error("OPENDISCORD_API_KEY must be set to a random value of at least 32 characters");
}
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a valid TCP port");
}

const discord = new Client({ intents: [GatewayIntentBits.Guilds] });
let ready = false;

discord.once("ready", () => {
  ready = true;
  console.info(`Discord bot connected as ${discord.user?.tag ?? "unknown"}`);
});

discord.on("error", (error) => console.error("Discord client error", error));

function sendJson(response: ServerResponse, status: number, payload: unknown): void {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(JSON.stringify(payload));
}

function isAuthorized(request: IncomingMessage): boolean {
  const authorization = request.headers.authorization;
  return typeof authorization === "string" &&
    authorization.startsWith("Bearer ") &&
    authorization.slice("Bearer ".length) === apiKey;
}

const server = createServer(async (request, response) => {
  if (request.method === "GET" && request.url === "/health") {
    sendJson(response, 200, { status: "ok", discordReady: ready });
    return;
  }

  if (!isAuthorized(request)) {
    sendJson(response, 401, { error: "unauthorized" });
    return;
  }

  if (request.method === "GET" && request.url === "/v1/guilds") {
    if (!ready) {
      sendJson(response, 503, { error: "discord_not_ready" });
      return;
    }
    const guilds = [...discord.guilds.cache.values()].map((guild) => ({
      id: guild.id,
      name: guild.name,
      iconUrl: guild.iconURL(),
      memberCount: guild.memberCount,
      ownerId: guild.ownerId,
      botPermissions: {
        viewChannels: guild.members.me?.permissions.has(PermissionFlagsBits.ViewChannel) ?? false,
        manageChannels: guild.members.me?.permissions.has(PermissionFlagsBits.ManageChannels) ?? false,
        manageRoles: guild.members.me?.permissions.has(PermissionFlagsBits.ManageRoles) ?? false,
        manageMessages: guild.members.me?.permissions.has(PermissionFlagsBits.ManageMessages) ?? false,
      },
    }));
    sendJson(response, 200, { guilds });
    return;
  }

  const match = request.url?.match(/^\/v1\/guilds\/([0-9]{17,20})\/structure$/);
  if (request.method === "GET" && match) {
    if (!ready) {
      sendJson(response, 503, { error: "discord_not_ready" });
      return;
    }
    const guild = discord.guilds.cache.get(match[1]!);
    if (!guild) {
      sendJson(response, 404, { error: "guild_not_found_or_bot_not_installed" });
      return;
    }
    try {
      const [channels, roles] = await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
      sendJson(response, 200, {
        guild: { id: guild.id, name: guild.name, memberCount: guild.memberCount },
        channels: [...channels.values()].filter(Boolean).map((channel) => ({
          id: channel!.id,
          name: channel!.name,
          type: channel!.type,
          parentId: "parentId" in channel! ? channel!.parentId : null,
          position: channel!.position,
        })),
        roles: [...roles.values()].map((role) => ({
          id: role.id,
          name: role.name,
          color: role.hexColor,
          position: role.position,
          managed: role.managed,
          permissions: role.permissions.bitfield.toString(),
        })),
      });
    } catch (error) {
      console.error("Guild structure fetch failed", error);
      sendJson(response, 502, { error: "discord_request_failed" });
    }
    return;
  }

  sendJson(response, 404, { error: "not_found" });
});

await discord.login(token);
server.listen(port, host, () => {
  console.info(`OpenDiscord API listening on http://${host}:${port}`);
});

function shutdown(): void {
  server.close();
  discord.destroy();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
