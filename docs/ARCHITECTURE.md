# Architecture and trust boundaries

## Runtime topology

```text
Android (Compose UI)
  ├─ OAuth2 browser flow (Discord identity / guild selection)
  ├─ encrypted local connection profile (backend URL + app API key)
  └─ typed OpenDiscord API client
          │ HTTPS
          ▼
OpenDiscord backend
  ├─ authenticated app API + Discord OAuth2 callback
  ├─ OpenCode session proxy + Discord MCP tools
  ├─ Discord bot Gateway client (Guilds intent initially)
  ├─ capability / permission checks
  ├─ operation planner + executor
  └─ append-only action audit
          │ official Discord API / Gateway
          ▼
Discord servers where the bot was installed
```

The Android APK never contains the bot token. The backend operator supplies it as an environment secret. The AI provider receives only the minimum context required to propose a plan; it never receives Discord credentials.

## Why the bot runs outside Android

A bot Gateway connection is a long-lived process. Android background limits, Doze, app force-stop, network changes, and device power state make a phone a poor always-on host. A backend or user-operated server is the reliable deployment target. The Android app remains the mobile control surface.

## Discord identity model

- Bot identity: performs server operations and is limited by its installed guilds, role hierarchy, and granted permissions.
- Human identity: OAuth2 is used only for explicitly authorized user-facing features. It is not a user-account automation token.
- No self-bot, private endpoint, client reverse engineering, or personal-account token support.
- A guild must already exist and the user must install the bot. The app can design and configure the guild after installation; it cannot create a new guild on behalf of the user.

## AI tool boundary

The OpenCode agent connects to the backend MCP endpoint over authenticated Streamable HTTP. The current MCP tool allowlist includes listing bot-connected servers, inspecting a guild, creating a channel, creating a basic role, and reading OpenDiscord activity. It does not expose arbitrary HTTP, shell access, bulk deletion, or permission-overwrite mutation. Each operation is validated against:
- schema and target guild;
- bot permissions and role hierarchy;
- Discord API limits and channel/role constraints;
- a policy classification (read-only, reversible, destructive);
- an explicit user approval requirement.

Execution results are verified against Discord after each operation. Every attempt is recorded without storing message bodies or credentials. OAuth user sessions are separate from bot API authentication; the OAuth scopes `identify guilds` are only used for identity and guild discovery.

## Message content

The first release audits server structure only: guild metadata, channels, roles, permission overwrites, and bot capabilities. It does not request the privileged Message Content intent. Any future content analysis must be a separately enabled, narrowly scoped feature with retention controls and policy review.

## Failure handling

- Respect Discord rate-limit responses and retry-after values; never bypass rate limits.
- Use idempotency keys for app-to-backend mutation requests.
- Treat timeouts as unknown outcomes until the remote state is re-read.
- Do not automatically retry destructive operations without checking current state.
- A deletion is irreversible; show exact target names and counts before confirmation.
