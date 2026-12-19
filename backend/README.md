# OpenDiscord backend

The backend owns the Discord bot Gateway connection, OAuth code exchange, and optional OpenCode proxy. It is deliberately separate from the Android APK.

## Setup

1. Install Node.js 22 or newer and copy `.env.example` to `.env`.
2. Create a Discord application and bot in the Discord Developer Portal.
3. Add the exact `DISCORD_REDIRECT_URI` value to the OAuth2 redirect list in the Developer Portal.
4. Set `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI`, `DISCORD_BOT_TOKEN`, and a random `OPENDISCORD_API_KEY` (at least 32 characters).
5. Invite the bot to a test server with only the permissions needed for your test.
6. Optionally set `OPENCODE_BASE_URL` and `OPENCODE_PASSWORD` to a reachable OpenCode server.
7. Set `OPENDISCORD_AUDIT_FILE` to a persistent writable path if deploying in a container (default: `./data/audit.jsonl`). Mount that directory as a persistent volume.
8. Run `npm install && npm run dev`.

Bind to localhost by default. For remote access, use HTTPS behind a reverse proxy. Never expose this API over public plain HTTP.

## API

All endpoints except `GET /health` and the OAuth browser routes require authentication.

### Discord OAuth2 user session

- `GET /auth/discord` — starts Authorization Code flow with `identify guilds` scopes and a one-time state.
- `GET /auth/discord/callback` — exchanges the code server-side and redirects to `opendiscord://oauth/callback?session=…`.
- `GET /v1/me` — user profile, authenticated with the short-lived OAuth session token.
- `GET /v1/me/guilds` — guilds the signed-in user can see, using the official OAuth `guilds` scope.

OAuth access tokens and app session tokens remain in backend memory; restart logs the user out. Audit events are stored as JSON Lines at `OPENDISCORD_AUDIT_FILE` and the latest 500 are loaded on startup. The app session expires within one hour. Do not log tokens. OAuth is for identity and guild discovery, not personal-account automation or unrestricted server control.

### Bot administration API

Use `Authorization: Bearer <OPENDISCORD_API_KEY>`.

- `GET /v1/guilds` — guilds the bot can see and its capability flags.
- `GET /v1/guilds/:guildId/structure` — channel and role inventory.
- `POST /mcp` — stateless MCP Streamable HTTP endpoint for OpenCode. Requires the same API-key bearer header. Exposes `list_servers`, `inspect_server`, `create_channel`, `create_role`, and `get_server_activity` tools. Create tools only create pending proposals; they never mutate Discord directly.
- `GET /v1/approvals` — list pending AI proposals.
- `POST /v1/approvals/:id/approve` — explicitly approve and execute one proposal.
- `POST /v1/approvals/:id/reject` — reject one proposal. Proposals expire after five minutes.
- `POST /v1/guilds/:guildId/channels` — create text, voice, or category channel. JSON: `{"name":"rules","kind":"text"}`; optional `parentId`.
- `DELETE /v1/guilds/:guildId/channels/:channelId` — requires `X-OpenDiscord-Confirm: DELETE`.
- `POST /v1/guilds/:guildId/roles` — create a role. JSON: `{"name":"Moderator"}`.
- `DELETE /v1/guilds/:guildId/roles/:roleId` — delete an unmanaged role; requires explicit confirmation header.
- `GET /v1/audit` — recent persisted action events across all bot-connected servers.
- `GET /v1/guilds/:guildId/audit` — recent persisted events for one server.

### OpenCode proxy

Use the app API key:
- `GET /v1/opencode/sessions` — list sessions.
- `POST /v1/opencode/sessions` — create a session.
- `POST /v1/opencode/sessions/:sessionId/message` — send a prompt.

The OpenCode password stays on the backend. Configure OpenCode with a remote MCP server so the agent can actually inspect and create Discord channels/roles. Add this to the OpenCode host configuration, replacing the URL with a backend URL reachable from the OpenCode process:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "opendiscord": {
        "type": "remote",
        "url": "https://YOUR_BACKEND_HOST/mcp",
        "oauth": false,
        "headers": {
          "Authorization": "Bearer {env:OPENDISCORD_API_KEY}"
        }
      }
    }
  }
}
```

Set `OPENDISCORD_API_KEY` in the OpenCode process environment to the same secret configured on the backend. Verify the connection with `opencode mcp list`. The MCP endpoint offers read tools and proposal-only create tools. A user must approve each proposed mutation in the Android app. It intentionally does not expose bulk deletion or permission-overwrite changes.

## Security notes

- Never commit `.env`, bot tokens, OAuth secrets, OpenCode passwords, or production API keys.
- Keep the audit file on a private persistent volume; it contains guild IDs and action metadata.
- Bot tokens and OpenCode credentials never go into the APK or model prompts.
- Rotate any credential that may have been exposed.
- The bot currently requests only the `Guilds` Gateway intent. It does not request Message Content, Guild Members, or Presence privileged intents.
- Server changes are restricted by bot permissions. AI-proposed channel/role creation requires in-app approval. Direct channel/role deletion requires the explicit confirmation header.
