# OpenDiscord backend

The backend owns the Discord bot Gateway connection and proxies an optional OpenCode server. It is deliberately separate from the Android APK.

## Local development

1. Install Node.js 22 or newer.
2. Copy `.env.example` to `.env`.
3. Create a Discord application and bot in the Discord Developer Portal.
4. Invite the bot to a test server with the least permissions required. The bot needs Manage Channels and/or Manage Roles only for those corresponding operations.
5. Set `DISCORD_BOT_TOKEN` and a random `OPENDISCORD_API_KEY` (at least 32 characters) in `.env`.
6. Optionally set `OPENCODE_BASE_URL` and `OPENCODE_PASSWORD` to a reachable OpenCode server.
7. Run `npm install && npm run dev`.

The API binds to `127.0.0.1` by default. For remote access, put it behind HTTPS and an authenticated reverse proxy. Never expose this API over public plain HTTP.

## API

All endpoints except `GET /health` require `Authorization: Bearer <OPENDISCORD_API_KEY>`.

- `GET /health` — liveness and bot readiness.
- `GET /v1/guilds` — guilds visible to the bot and its capability flags.
- `GET /v1/guilds/:guildId/structure` — channels and roles.
- `POST /v1/guilds/:guildId/channels` — create a text, voice, or category channel. JSON: `{"name":"rules","kind":"text"}`; kind defaults to text. Optional `parentId` assigns a channel to a category.
- `DELETE /v1/guilds/:guildId/channels/:channelId` — delete a channel. Requires `X-OpenDiscord-Confirm: DELETE`.
- `POST /v1/guilds/:guildId/roles` — create a role. JSON: `{"name":"Moderator"}`.
- `DELETE /v1/guilds/:guildId/roles/:roleId` — delete an unmanaged role. Requires `X-OpenDiscord-Confirm: DELETE`.
- `GET /v1/guilds/:guildId/audit` — in-memory action audit for the current process.
- `GET /v1/opencode/sessions` — list OpenCode sessions when configured.
- `POST /v1/opencode/sessions` — create an OpenCode session.
- `POST /v1/opencode/sessions/:sessionId/message` — send a message to an OpenCode session.

Mutation endpoints check the bot's Manage Channels / Manage Roles permissions. This first API iteration does not yet implement permission-overwrite editing, a durable audit database, OAuth user sessions, or a full approval-plan engine. Do not expose the API to untrusted clients.

## Secrets

Never commit `.env`, bot tokens, OAuth secrets, OpenCode passwords, or production API keys. Bot tokens and OpenCode credentials stay server-side and are never returned to the Android client or included in model prompts. Rotate credentials immediately if exposed.

## Discord scope

The bot requests only the `Guilds` Gateway intent. It does not request Message Content, Guild Members, or Presence privileged intents. It does not automate user accounts or access personal DMs.
