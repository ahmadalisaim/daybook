# Daybook: Android and Bluetooth sync

Version 0.4.0 keeps notes in local SQLite on Windows and Android. Optional sync transfers note versions directly over Bluetooth Classic (secure RFCOMM). Cloud services, network servers, Wi-Fi, Tailscale, accounts, and an internet connection are not required.

## Install or update

- Windows: run [the Windows x64 installer](https://github.com/ahmadalisaim/daybook/releases/download/v0.4.0/Daybook_0.4.0_x64-setup.exe), closing Daybook normally first.
- Android: install [the signed Android ARM64 APK](https://github.com/ahmadalisaim/daybook/releases/download/v0.4.0/Daybook-0.4.0-android-arm64.apk) over the existing app. Do not uninstall first; uninstalling removes its private data.
- The Android release supports ARM64 phones running Android 7/API 24 or later.
- Updates retain the existing databases and note history. Older network pairing settings are ignored. There is no TCP/HTTPS listener in this version.

## Connect once

1. Turn Bluetooth on in Windows and Android.
2. Pair your phone and PC using their system Bluetooth settings. Confirm any matching number on both devices.
3. Open Daybook on both devices.
4. On Windows, open **Bluetooth sync** in the journal sidebar and choose **Enable Bluetooth sync**.
5. On Android, open **Bluetooth sync**, tap **Show paired devices**, and allow **Nearby devices** if requested.
6. Select your PC, enter the 16-character code displayed in Windows Daybook, and tap **Connect to PC**.
7. Notes sync automatically once connected. Existing notes on both devices are merged. **Sync now** remains available for an immediate check.

The Bluetooth settings may label the paired PC as disconnected when no transfer is active; that is normal. Daybook creates its own short-lived connection when syncing.

## Daily use

Open Daybook on both devices and keep them nearby with Bluetooth turned on. The phone syncs automatically on opening/returning to the app, about 1.2 seconds after saving a note, and every 15 seconds after a successful transfer to pick up PC edits. Both devices send their changes during the same transfer. No Sync now click is needed. The PC must be awake and Bluetooth sync must be enabled there.

If the PC is unavailable, the phone retries after 5, 15, 30, and then up to 60 seconds between attempts (in addition to the connection timeout). Returning to the app triggers an immediate retry. Transfer attempts do not overlap. Bluetooth settings may show the devices as paired rather than continuously connected; Daybook opens a short-lived connection for each exchange.

Automatic syncing pauses while the phone app is in the background or closed and resumes when it returns to the foreground. This version does not run an always-on Android background service. Notes always save locally, including while disconnected. The journal does not resend already-confirmed note bodies on each automatic check.

Notes always save locally, even when Bluetooth is unavailable. An interrupted transfer can be retried without duplicating or replacing immutable versions. The last-sync time changes only after a complete exchange. Larger journals may take longer over Bluetooth.

Choose **Turn off Bluetooth sync** on Windows to stop accepting transfers. If left enabled, the Bluetooth listener resumes next time Daybook opens. **Forget this PC** on Android removes its Daybook connection without deleting notes or the system Bluetooth pairing.

## Sidebar and app icons

The app name is displayed as **Daybook**. The Windows icon and Android launcher icons use the same cream open-book symbol on sage green as the journal sidebar. On a phone, swipe left across the open sidebar to close it; vertical gestures scroll the journal list. Short drags return the sidebar to its open position. The close button and outside tap remain available.

## Conflicting edits

If both devices independently edit the same day, both versions remain in history. Open **Review sync changes**, inspect the versions, and choose **Keep this version**, or edit the day to combine the text. The resolution is sent during the next automatic sync; Sync now can also send it immediately.

## Data and privacy

- Windows database: `%APPDATA%\com.daybook.desktop\daybook.sqlite3`.
- Android database: the app's private data directory.
- Windows stores its Bluetooth code and enable preference in `sync_settings`; Android stores the selected PC and code there.
- Secure RFCOMM requires OS pairing and Bluetooth link authentication/encryption. Daybook also checks the private connection code before exchanging notes.
- Local databases, backups, exports, and version history are not encrypted at rest. Keep the connection code and backups private.
- Existing `sync-host.json` from version 0.2 is not loaded or used. Old network pairing files are obsolete.
- Browser previews have separate localStorage notes and cannot participate in Bluetooth sync.

## Troubleshooting

**PC is missing:** pair it in Android Bluetooth settings first, then refresh **Show paired devices**. Daybook lists paired devices; it does not scan for strangers or request location permission.

**Nearby devices denied:** allow that permission for Daybook in Android Settings, then try again.

**Transfer stopped:** check Bluetooth is on, the PC is awake, both apps are open, and Windows Daybook says **Ready for your phone**. Stay nearby and retry. Notes remain available locally.

**Wrong code:** use the code from the selected PC's Daybook panel, including all 16 letters/numbers. Hyphens and spaces are optional.

No firewall rule, router setting, or VPN is needed. A TCP 8443 rule created for the old version is obsolete; this build does not listen on that port.

## Build and test

From the project directory:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Package
powershell -ExecutionPolicy Bypass -File .\scripts\android.ps1
```

The Android script uses `.tools/android/` (JDK 17, SDK 36, NDK 27.2) and builds, aligns, signs, and verifies the ARM64 release. Keep `.tools/android/daybook-release.jks` and `.tools/android/signing.json` backed up securely; the same key is needed for updates. The script handles Windows systems without symbolic-link privileges.

```powershell
$env:PATH = "$(Join-Path $PWD '.tools/bin');$env:USERPROFILE\.cargo\bin;$env:PATH"
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

`src-tauri/src/bluetooth.rs` contains the Bluetooth transport, Windows RFCOMM listener, and shared exchange protocol. Android's native socket bridge is `src-tauri/gen/android/app/src/main/java/com/daybook/desktop/BluetoothPlugin.kt`. `src-tauri/src/sync.rs` retains the shared version graph and conflict handling. The UI is `src/components/SyncPanel.tsx`.

Browser tests check the journal and responsive UI. Rust tests cover authentication, retry safety, persistence, and conflicting offline edits. An actual Windows-to-phone Bluetooth exchange is required to validate radio drivers, pairing, permissions, and device behavior.

## Verification on this PC and phone

On 23 November 2026, version 0.3.0 was installed on this Windows PC and the connected Samsung Galaxy A55. The devices were paired through system Bluetooth settings. Real transfers were verified in both directions: Windows notes appeared on Android, an Android edit reached Windows, and a subsequent Windows change returned to Android. The temporary test text was removed by restoring the original note content and syncing again. Both final release installers were rebuilt with the sync-dialog layout correction and installed over the existing apps. Note storage and conflict/retry tests passed, as did the desktop and mobile browser checks. The old HTTPS listener and temporary Windows debugging listener were closed.

Version 0.3.1 was subsequently built and installed on both devices. Real Android edits reached Windows automatically after saving, and Windows edits returned to Android on the automatic check without tapping Sync now. A note saved on Android while Windows Daybook was closed transferred automatically after reopening the PC app. The temporary test content was restored, and the original contents of all notes were verified on Windows and Android. Nine JavaScript tests, five Rust tests, and the desktop/mobile browser checks passed. JavaScript tests cover non-overlapping transfers, retries, pausing, resuming, and cleanup; the additional Rust test verifies that routine checks do not resend confirmed note bodies.



Version 0.3.2 adds the capitalized Daybook branding, matching open-book Windows/Android icons, and touch dismissal of the phone sidebar. The signed update was installed on the main Android profile and Windows. A real left swipe closed the sidebar on the Galaxy A55; the mobile browser check also verified short-drag snap-back and vertical gestures without dismissal. The installed Windows executable's icon was extracted and visually checked. The Windows app was observed running after installation, the original notes and saved timestamps were unchanged, and Samsung's cloned profile remained uninstalled for Daybook.


Version 0.3.3 (30 November 2026) replaces the native date control with a cream-and-sage React DayPicker calendar shared by the Windows and Android UI. It includes month navigation, markers for dates with notes, Today, keyboard selection, and a validated date-jump field. The Windows installer was built, installed, and checked inside the native app. Calendar navigation and dismissal left notes and saved timestamps unchanged. Desktop/mobile calendar checks, the existing journal and swipe checks, and nine JavaScript tests passed. A signed ARM64 Android APK was rebuilt and verified; no phone was connected for installing or testing that APK on a physical device during this update.


## Dark mode, tags, search, and activity (0.4.0)

- **Dark mode:** use the switch in the journal sidebar. The sage theme covers the editor, title bar, calendar, dialogs, and Markdown preview. The choice is remembered locally on each device. Android also updates status/navigation bar icon colors.
- **Tags:** below a note's title, enter a tag and press Enter or Add. Commas can add several tags. Leaving the field also adds valid pending tags. Remove a tag with its X button. Tags are normalized to lowercase, duplicates are removed, and each note supports up to 20 tags of 32 characters each.
- **Search:** the existing search now includes tags. Open **Filters** to combine a tag with inclusive From/To dates and text search. **Reset dates** preserves the text and tag criteria; **Clear search** resets all criteria.
- **Writing activity:** open it in the sidebar for a yearly calendar. Cell intensity represents body word count, and the summary shows days with notes, total body words, and the longest consecutive-day streak within that year. Notes with only a title or tags count as days with notes; completely blank records do not. Select a cell to open its day. Use arrow keys on a focused cell; Home/End jump to the first/last day. On a phone, scroll horizontally across the year.

### Update both devices for tag syncing

Install 0.4.0 or newer on **both Windows and Android** before using Bluetooth sync. Older apps do not understand tags; exchanges with an incompatible version stop with an update message before transferring note changes. Existing Bluetooth pairing credentials are retained, so pairing again is normally unnecessary after both apps are updated. While only one device is updated, notes remain local and available.

The SQLite database upgrades to schema 3. A consistent safety copy is created first at `%APPDATA%\com.daybook.desktop\backups\before-tags-upgrade.sqlite3` on Windows (the equivalent private backup folder on Android). Existing note text, dates, timestamps, history, and event identifiers are retained. Do not run an older app against the upgraded database.

JSON exports now use backup version 2 to include tags. This update accepts legacy version 1 backups and new version 2 backups. Older Daybook apps cannot import new version 2 exports. Imports continue to keep existing dates instead of replacing their notes.

### 0.4.0 verification

On 30 November 2026, the Windows 0.4.0 update was installed and checked in the native app. Dark mode and its native appearance bridge worked and survived reload; yearly activity and date-range controls worked. Existing note text, tags, saved timestamps, and immutable version identifiers matched the pre-install baseline. The database passed SQLite quick-check at schema 3, and its pre-upgrade schema 2 safety backup was verified. Twelve JavaScript tests, six Rust tests, and the feature/calendar/journal/mobile browser checks passed. The signed 0.4.0 ARM64 APK was built and its signature verified. No Android device was connected, so installation, native dark-system-bar behavior, and a real Bluetooth exchange on the new APK still require a connected phone. The transport tests cover the new tag payload and incompatible-peer protection.
