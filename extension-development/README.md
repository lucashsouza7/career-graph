# CareerGraph [DEVELOPMENT]: 1-Click Local Browser Extension

Developer-only Manifest V3 extension targeting your isolated local CareerGraph Development stack at `http://localhost:3001`, so experiments never touch your Production workspace on `:3000`.

> **Current Version:** `v1.0.0` | Target Origin: `http://localhost:3001` | [Changelog](./CHANGELOG.md) | [Production Extension Guide](../extension/README.md)

## Recent Releases

| Version | Date | Summary |
| :--- | :--- | :--- |
| `v1.0.0` | 2026-12-31 | Renamed from `extension-staging/` to `extension-development/` (`DEVELOPMENT :3001` badge), bumped to `1.0.0`, updated connection instructions to `./scripts/development.sh up`, and preserved `README.md`/`CHANGELOG.md` during script syncs. |
| `v0.2.3.1` | 2026-12-30 | Tracked the isolated `:3001` developer extension in Git with automated Manifest V3 least-privilege and zero-remote-URL CI checks. |

See the full Development extension history in [CHANGELOG.md](./CHANGELOG.md).

## Install Locally (Unpacked Development Extension)

1. Start the isolated Development stack:
   ```bash
   # macOS / Linux
   ./scripts/development.sh up

   # Windows PowerShell
   .\scripts\development.ps1 up
   ```
2. Open `chrome://extensions`, `edge://extensions`, or `brave://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the `extension-development/` folder in this repository.
4. Pin **CareerGraph [DEVELOPMENT]: 1-Click Job Capture** (identified by the amber `DEVELOPMENT :3001` badge in the popup).

## Syncing from Production Extension

After editing files in `extension/`, sync `extension-development/` with:

```bash
./scripts/development.sh extension
```

## Privacy & Security Model

| Guardrail | Behavior |
| :--- | :--- |
| Manifest V3 least privilege | Requests only `activeTab` and `scripting` permissions. |
| Development-only localhost access | Restricted strictly to `http://localhost:3001/*` and `http://127.0.0.1:3001/*`. |
| Automatic version bridge | `background.js` re-injects `localhost_bridge.js` into open `:3001` tabs on reload. |
| Zero credentials or cookies | Reads only visible active-tab job text (capped at 100,000 characters), uses zero `innerHTML`, and contains zero remote URLs. |
