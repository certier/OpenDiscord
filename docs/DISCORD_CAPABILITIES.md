# Discord capability matrix

This matrix is the product contract. UI features must remain disabled or clearly marked unavailable until the bot installation, API support, and permissions make them valid.

| Feature | Supported path | Requirements / limitations |
|---|---|---|
| Inspect guild, channels, roles | Official bot API | Bot must be installed in the guild. |
| Create/edit/delete channels | Official bot API | Relevant channel-management permission; deletion is destructive. |
| Create/edit/delete roles | Official bot API | Manage Roles and role hierarchy; bot cannot manage roles above its highest role. |
| Edit channel permission overwrites | Official bot API | Manage Roles / channel permissions as applicable; always preview effective access changes. |
| Moderate members | Official bot API | Specific moderation permissions and hierarchy constraints. |
| Delete other members' guild messages | Official bot API | Manage Messages in the channel; message-content access is not automatically granted. |
| Bulk delete messages | Official bot API | Discord bulk-delete endpoint rejects messages older than 14 days. |
| Close a user's personal DM | No supported bot API | Not implemented. |
| Clear a user's personal DM history | No supported bot API | Not implemented. |
| Automate a normal user account | Prohibited self-bot pattern | Not implemented. |
| Create a brand-new guild | User action in Discord client | User creates the guild, then installs the bot. |

## Permission policy

Request only permissions needed by enabled features. Avoid Administrator as a default. The setup screen must explain each requested permission and offer a least-privilege install URL. A failed permission check must explain the missing permission rather than attempting a workaround.
