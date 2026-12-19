# OpenDiscord

OpenDiscord is an Android-first Discord server administration app built around a native agent workflow. The project is importing the complete MIT-licensed AndCode source tree as its coding-agent foundation and adapting it for Discord administration.

## Implemented

- Native Kotlin + Jetpack Compose Android client.
- Live Discord bot backend with guild discovery and channel/role structure inspection.
- Direct create-channel and create-role operations; explicit confirmation required for channel and role deletion. AI-proposed creates require explicit in-app approval.
- In-memory audit events for bot actions.
- Server-side OpenCode session proxy (list/create sessions and send prompts).
- MCP endpoint exposing Discord guild inspection, channel/role proposals, and activity tools to the OpenCode agent; mutations require user approval in the app.
- Real Discord OAuth2 Authorization Code login using the official `identify guilds` scopes, server-side code exchange, an app deep link, and short-lived app sessions.
- AndCode upstream source imported at `third_party/and-code/`, including its OpenCode API, session, ACP, workspace, runtime, and UI implementation, with the upstream MIT license retained.
- GitHub Actions for the OpenDiscord Android app, backend type-check/build, and a separate build of the imported upstream AndCode application.

## Setup

See [backend/README.md](backend/README.md). Configure the Discord bot token, API key, OAuth application credentials, and optional OpenCode server password as backend environment secrets. Never put these credentials in the APK or commit them.

The Android Servers screen can open Discord OAuth sign-in and connect to the bot API. For Android Emulator, a backend on the host is normally reachable at `http://10.0.2.2:8787`; on a physical phone, use the backend machine's LAN address or HTTPS host.

## Important Discord boundaries

OAuth sign-in identifies the real Discord user and lists guilds visible under the granted scopes. It does not automate the personal account. Actual server modifications run through the installed bot and are limited by its permissions and role hierarchy. Users create guilds in the official Discord client and then install the bot. Personal DMs cannot be managed through the bot API.

## Current gaps

This is not yet a finished release. The AndCode upstream source is preserved under `third_party/and-code/` and is built as a separate CI artifact; it is not yet merged into the OpenDiscord launcher/application flow. The current Agent tab creates OpenCode sessions, sends prompts, and provides an approval queue for AI-proposed channel/role creation. The OpenCode server must be configured with the remote `opendiscord` MCP server documented in `backend/README.md` before its agent can call Discord tools. Native AndCode event streaming/runtime UI, permission-overwrite editing, persistent audit storage, and signed release builds remain to be integrated and verified.

## License

OpenDiscord original code is under development. AndCode-derived source and its copyright/license notice are retained in `third_party/and-code/LICENSE`.
