# OpenDiscord

OpenDiscord is an Android-first Discord server administration app with an OpenCode-powered agent backend. The goal is to bring an AndCode-style agent experience to Discord server setup, inspection, repair, and maintenance.

## Current implementation

- Native Kotlin + Jetpack Compose Android app.
- Backend Discord bot worker using discord.js.
- Authenticated API to list bot-connected guilds and inspect channel/role structure.
- Guarded API operations to create channels and roles, and explicitly confirmed deletion of channels and unmanaged roles.
- In-memory audit events for actions made through this process.
- Optional backend proxy to an existing OpenCode server for listing/creating sessions and sending prompts.
- GitHub Actions Android debug build and backend type-check/build.

This is an actively developed project, not yet a complete AndCode-derived app. Discord OAuth sign-in, native OpenCode chat/session UI, permission-overwrite editor, persistent audit storage, approval-plan workflow, and the full AndCode source integration are still outstanding. Builds must pass CI before an APK is considered verified.

## Getting started

See [backend/README.md](backend/README.md) for Discord bot setup, environment variables, API endpoints, and OpenCode configuration. The bot token, API key, and OpenCode password belong only in backend deployment secrets. Never put them in the APK or commit them.

The Android Servers screen currently connects to the backend using its URL and API key. For an Android emulator, a backend running on the host machine is typically reachable at `http://10.0.2.2:8787`; for a physical phone, use the backend machine's LAN address or a public HTTPS endpoint.

## Discord limitations

OpenDiscord uses official Discord bot APIs. It does not use self-bots or personal account tokens. The bot can only manage servers where it is installed and has the required permissions and role hierarchy. Users create guilds in the official Discord client and then install the bot. Personal DMs cannot be managed through this bot API.

## License

Original OpenDiscord code is being developed in this repository. Any AndCode-derived code will retain the upstream MIT license and copyright notices when it is imported.
