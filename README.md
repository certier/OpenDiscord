# OpenDiscord

OpenDiscord is an Android-first, AI-assisted Discord server administration console.

It is designed around the official Discord application/bot APIs. It is **not** a self-bot and will never automate a normal Discord user account, scrape private endpoints, or ask users to paste their personal Discord account token.

## Product direction

- AI-assisted server audits and repair plans.
- Server structure designer for categories, text/voice channels, roles, and permission overwrites.
- Safe cleanup recommendations for duplicate/unused roles, empty channels, and inconsistent permissions.
- Member and moderation workflows exposed only when the installed bot has the required permissions.
- A review/preview/approval step before destructive or broad changes.
- Audit log of every action and its result.
- OAuth2 sign-in for identity and server selection only where the official scopes support it.
- Android client built with Kotlin and Jetpack Compose.

## Important Discord API boundaries

Discord does not provide a supported way for a bot to close or clear a user's personal DMs, or to control a normal user account. OpenDiscord will not implement self-bot behavior. The bot can only operate in servers where the user has installed it and granted the necessary permissions. A user creates the Discord server in the official Discord client, then installs the OpenDiscord bot; OpenDiscord can then configure that server.

The Android app is the control plane. Long-running bot Gateway connections and secret-bearing Discord operations belong in a separately deployed worker/backend, not inside an APK. Bot tokens must remain server-side and must never be sent to the AI model or committed to this repository.

## Architecture

- `app/`: native Android application (Compose UI, navigation, state, secure local settings).
- `core/model/`: typed domain models and capability-aware operation plans (to be introduced).
- `core/discord/`: official Discord API client contracts and DTOs (to be introduced).
- `core/ai/`: provider-neutral AI planning interface and tool allowlist (to be introduced).
- `backend/`: separately deployable bot worker/API (to be introduced; secrets supplied at runtime).
- `docs/`: architecture, permissions, threat model, and setup documentation.

The app must not claim an operation is supported until the official API, bot installation, and permission checks confirm it.

## Safety model

1. Read-only inspection first.
2. Produce a typed change plan with exact target IDs and before/after values.
3. Validate bot permissions, hierarchy, rate limits, and API constraints.
4. Show a human-readable preview.
5. Require explicit user confirmation for every destructive or high-impact batch.
6. Execute through the backend using the bot identity.
7. Verify results and write an audit event.
8. Prefer reversible edits; clearly mark irreversible deletion.

Message-content analysis is opt-in and minimized. Server configuration audits should work without requesting the privileged Message Content intent.

## Build

Open the project in Android Studio with Android SDK 35 installed, or use a compatible Gradle 8.7+ installation:

```sh
gradle :app:assembleDebug
```

## License

The Android application is currently being developed in this repository. Third-party source reuse must retain its original copyright and license notices. AndCode-derived components will be attributed and included with their applicable MIT license notice when integrated.
