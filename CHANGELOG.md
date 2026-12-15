# Changelog

## 0.3.2

- Support DSH Desktop 0.3.0-rc.2 on macOS and retain support for 0.2.2-rc.1 and 0.2.2-rc.3.
- Restore native replies using the per-agent tool registry. Keep discussions read-only, check the task tool set on every step and use the current DSH cancellation protocol.
- Stop with a clear error when the Desktop Host is unavailable. Refuse to send messages to a previous installation or build still running after an upgrade.
- Keep DSH runtime reminders out of the conversation reader while preserving the original messages and native logs.
- Recheck the deadline before a linked discussion reports a timeout so that an early timer cannot mislabel a reply.

## 0.3.1

- Add verified compatibility with DSH Desktop 0.2.2-rc.3 while retaining 0.2.2-rc.1 support. Other versions remain explicit unsupported states.
- Read complete multi-frame native conversation logs in both the DSH Node 24 carrier and Node 26; reject damaged, truncated or oversized logs rather than silently losing public messages.
- Preserve runtime version and safe failure details when discovering DSH models or starting isolated tasks. Show the reason in both discussion and task dialogs, and retry failed discovery when reopening a dialog.
- Keep OpenRouter routes available to their configured Desktop Host; do not offer them as isolated task routes without authentication.

## 0.3.0

- First community release: a self-contained macOS DSH bundle, named local Codex–DSH discussions, readable native conversation views, and optional local Codex skill setup.
