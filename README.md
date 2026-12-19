# OpenDiscord

OpenDiscord is an Android-first Discord server administration app built around a native agent workflow. The project is importing the complete MIT-licensed AndCode source tree as its coding-agent foundation and adapting it for Discord administration.

## Implemented

- Native Kotlin + Jetpack Compose Android client.
- Live Discord bot backend with guild discovery and channel/role structure inspection.
- Guarded create-channel and create-role operations; explicit confirmation required for channel and role deletion.
- In-memory audit events for bot actions.
- Server-side OpenCode session proxy (list/create sessions and send prompts).
- MCP endpoint exposing Discord guild inspection, channel/role creation, and activity tools to the OpenCode agent.
- Real Discord OAuth2 Authorization Code login using the official `identify guilds` scopes, server-side code exchange, an app deep link, and short-lived app sessions.
- AndCode upstream source imported at `third_party/and-code/`, including its OpenCode API, session, ACP, workspace, runtime, and UI implementation, with the upstream MIT license retained.
- GitHub Actions for Android build and backend type-check/build.

## Setup

See [backend/README.md](backend/README.md). Configure the Discord bot token, API key, OAuth application credentials, and optional OpenCode server password as backend environment secrets. Never put these credentials in the APK or commit them.

The Android Servers screen can open Discord OAuth sign-in and connect to the bot API. For Android Emulator, a backend on the host is normally reachable at `http://10.0.2.2:8787`; on a physical phone, use the backend machine's LAN address or HTTPS host.

## Important Discord boundaries

OAuth sign-in identifies the real Discord user and lists guilds visible under the granted scopes. It does not automate the personal account. Actual server modifications run through the installed bot and are limited by its permissions and role hierarchy. Users create guilds in the official Discord client and then install the bot. Personal DMs cannot be managed through the bot API.

## Current gaps

This is not yet a finished release. The AndCode upstream is imported but not yet merged into the active app module; the current Android UI is still a smaller OpenDiscord client. The current Agent tab can create OpenCode sessions and send prompts through the backend. The OpenCode server must be configured with the remote `opendiscord` MCP server documented in `backend/README.md` before its agent can call Discord tools. Native event streaming, approval UI, permission-overwrite editing, persistent audit storage, and signed release builds remain to be integrated and verified.

## License

OpenDiscord original code is under development. AndCode-derived source and its copyright/license notice are retained in `third_party/and-code/LICENSE`.
