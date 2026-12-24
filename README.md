# Daybook

[Visit the Daybook website](https://ahmadalisaim.github.io/daybook/)

A private daily journal for Windows and Android. Tauri 2 + React + TypeScript + Rust + SQLite, with offline notes and optional direct Bluetooth sync.

Download [Daybook for Windows x64](https://github.com/ahmadalisaim/daybook/releases/download/v0.4.0/Daybook_0.4.0_x64-setup.exe) or [Daybook for Android ARM64](https://github.com/ahmadalisaim/daybook/releases/download/v0.4.0/Daybook-0.4.0-android-arm64.apk). Android requires version 7 or later. [Release notes and checksums](https://github.com/ahmadalisaim/daybook/releases/tag/v0.4.0).

See [Android installation and device sync](ANDROID_AND_SYNC.md) for the APK, pairing, and Android build instructions.

See [the development guide](DEVELOPMENT_GUIDE.md) for the full project structure, UI editing examples, live preview, testing, and building/installing updates.

Version 0.1.1 fixes the startup white flash: the native window uses the journal background and opens after page load, the initial HTML displays a journal loading view, and Markdown preview code loads on demand.

Version 0.1.2 adds a cream-and-sage custom title bar with native dragging and minimize/maximize/restore/close controls, plus a matching date navigation toolbar. Close continues to wait for pending note saves.

## Run on Windows

Install Node.js LTS, Rust stable (MSVC), Microsoft Visual Studio Build Tools with **Desktop development with C++**, and WebView2 Runtime. See https://v2.tauri.app/start/prerequisites/ .

```powershell
npm install
npm run desktop
```

On the current machine, you can also run `powershell -ExecutionPolicy Bypass -File scripts/desktop.ps1`; this uses the local npm bootstrap when npm is not on PATH.

```powershell
npm test
npm run build
cd src-tauri
cargo test
cd ..
npm run package
```

The installer is generated in `src-tauri/target/release/bundle/nsis/`.

With the local bootstrap, build the installer using `powershell -ExecutionPolicy Bypass -File scripts/desktop.ps1 -Package`.

For browser integration checks, start `npm run dev` in a separate terminal, then run `npx playwright install chromium` and `node scripts/smoke.mjs`. The check uses an isolated browser profile and verifies autosave/reload, Markdown, search, backup export/import, save-on-navigation, and preserving text after a simulated disk failure. A preview screenshot is written to `artifacts/daybook.png`.

`npm run dev` opens the browser preview on http://127.0.0.1:1420. Preview data is stored in that browser's localStorage, separately from the desktop SQLite database. Export a JSON backup to transfer notes between them.

## First version

- One Markdown entry per local calendar date, title and body, date navigation, journal list.
- Debounced autosave, Ctrl+S, save status and retry. Navigation and window close wait for pending saves. Failed saves keep the window open.
- Markdown preview and export. Raw HTML is not rendered.
- SQLite FTS5 prefix/token search (browser preview uses substring search).
- Portable JSON backup/import. Imports add missing dates and keep existing entries; no replacement or deletion.
- Automatic daily SQLite snapshots on startup / first save, plus previous versions saved to the `revisions` table. Revision browsing is reserved for a future version.

## Structure

```text
src/
  App.tsx                 Journal interface and save coordination
  styles.css              Desktop layout
  domain/notes.ts         Models, dates, backup validation
  services/notes.ts       Typed Tauri command boundary; browser preview adapter
src-tauri/
  src/main.rs             Windows executable entry point
  src/lib.rs              Shared desktop/mobile initialization and commands
  src/storage.rs          SQLite transactions, search, revisions, backups
  src/sync.rs             Immutable note versions, conflict detection, merging
  src/bluetooth.rs        Windows/Android Bluetooth pairing and sync
  migrations/             Versioned SQLite schema
  capabilities/           Minimal window permissions
  tauri.conf.json         Windows application and NSIS installer settings
```

SQLite and daily snapshots live in the OS application-data directory for `com.daybook.desktop` (normally `%APPDATA%/com.daybook.desktop`). The `backups` subdirectory contains consistent SQLite snapshots created with the SQLite backup API. Notes and backups are not encrypted. Copy JSON exports off-device for protection against disk failure. Automatic snapshots are retained until manually removed.

Notes work offline without a cloud service, account, or telemetry. Optional Bluetooth sync exchanges notes automatically while both apps are open. The phone sends saved edits and checks for PC changes every 15 seconds, with retries while disconnected. Attachments, rich text, and cloud-provider integrations are not included.



Version 0.4.0 adds a remembered dark theme, tags included in storage/backups/Bluetooth history, combined text/tag/date filtering, and an annual activity calendar with word totals and streaks. Use the sidebar for Dark mode, Filters, and Writing activity; edit tags below the note title. Update both Windows and Android to 0.4.0 before Bluetooth syncing tags. Older note databases are backed up before migrating to schema 3; JSON backup versions 1 and 2 can be imported.
