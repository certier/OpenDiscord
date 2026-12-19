# OpenDiscord backend

This service owns the Discord bot Gateway connection and all bot credentials. It is deliberately separate from the Android APK.

## Local development

1. Install Node.js 22 or newer.
2. Copy `.env.example` to `.env`.
3. Create a Discord application and bot in the Discord Developer Portal.
4. Invite the bot to a test server with the least permissions required. Start with View Channels; add Manage Channels / Manage Roles only when testing those operations.
5. Set `DISCORD_BOT_TOKEN` and a random `OPENDISCORD_API_KEY` (at least 32 characters) in `.env`.
6. Run:

```sh
npm install
npm run dev
```

The API binds to `127.0.0.1` by default. For remote access, place it behind HTTPS with an authenticated reverse proxy and configure `HOST` appropriately. Do not expose the service directly to the public internet over plain HTTP.

## Current endpoints

- `GET /health` — unauthenticated liveness/readiness metadata only.
- `GET /v1/guilds` — authenticated list of guilds the bot can currently see and a small set of bot capability flags.
- `GET /v1/guilds/:guildId/structure` — authenticated structural inventory of channels and roles. Does not fetch message history or message content.

All `/v1/*` requests require `Authorization: Bearer <OPENDISCORD_API_KEY>`.

## Secret handling

- Never commit `.env`, bot tokens, OAuth client secrets, or production API keys.
- Never put the bot token in Android resources, BuildConfig, logs, crash reports, AI prompts, or client responses.
- Use a distinct random API key per deployment and rotate it if exposed.
- Use a secret manager in production. Environment files are for local development only.

## Scope

The initial worker requests only the `Guilds` Gateway intent. It intentionally does not request Message Content, Guild Members, or Presence privileged intents. Add intents only with a documented product requirement and Discord approval where required.
