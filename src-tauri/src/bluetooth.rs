use crate::{
    storage::{err, Database},
    sync::{self, Event},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    sync::{Arc, Mutex},
};
#[cfg(target_os = "android")]
use tauri::Manager;
use tauri::State;

fn legacy_version() -> u8 {
    1
}
fn check_version(version: u8) -> Result<(), String> {
    if version != 2 {
        return Err(
            "Update Daybook on both devices to version 0.4.0 or newer before syncing tags.".into(),
        );
    }
    Ok(())
}
const MAX_FRAME: usize = 16 * 1024 * 1024;
const SERVICE_ID: &str = "caf68c7b-30f5-4df0-b98b-8c516ec9db32";

#[derive(Serialize, Deserialize)]
struct Exchange {
    #[serde(default = "legacy_version")]
    version: u8,
    code: String,
    events: Vec<Event>,
    known: Vec<String>,
}
#[derive(Serialize, Deserialize)]
struct Reply {
    #[serde(default = "legacy_version")]
    version: u8,
    events: Vec<Event>,
    #[serde(default)]
    known: Vec<String>,
    more: bool,
    error: Option<String>,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Device {
    address: String,
    name: String,
}
#[derive(Clone, Serialize, Deserialize)]
struct Peer {
    address: String,
    name: String,
    code: String,
}
#[derive(Serialize)]
pub struct Status {
    enabled: bool,
    code: Option<String>,
    peer: Option<Device>,
    error: Option<String>,
}

fn setting(db: &Database, key: &str) -> Result<Option<String>, String> {
    use rusqlite::OptionalExtension;
    db.conn
        .lock()
        .map_err(err)?
        .query_row("SELECT value FROM sync_settings WHERE key=?1", [key], |r| {
            r.get(0)
        })
        .optional()
        .map_err(err)
}
fn set(db: &Database, key: &str, value: &str) -> Result<(), String> {
    db.conn.lock().map_err(err)?.execute("INSERT INTO sync_settings(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [key,value]).map_err(err)?;
    Ok(())
}
fn events(db: &Database) -> Result<Vec<Event>, String> {
    let c = db.conn.lock().map_err(err)?;
    sync::read_events(&c, false)
}
fn peer(db: &Database) -> Result<Option<Peer>, String> {
    setting(db, "bt_peer")?
        .map(|v| serde_json::from_str(&v).map_err(err))
        .transpose()
}
fn normalize_code(code: &str) -> Result<String, String> {
    let value: String = code
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .collect::<String>()
        .to_ascii_uppercase();
    if value.len() != 16 || !value.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Enter the 16-character Bluetooth code shown in Daybook on your PC.".into());
    }
    Ok(value)
}
fn respond(db: &Database, code: &str, request: Exchange) -> Result<Reply, String> {
    use subtle::ConstantTimeEq;
    if !bool::from(request.code.as_bytes().ct_eq(code.as_bytes())) {
        return Err("The Bluetooth code does not match this PC.".into());
    }
    check_version(request.version)?;
    if request.events.len() > 50 || request.known.len() > 100_000 {
        return Err("Sync batch is too large.".into());
    }
    sync::apply(db, request.events)?;
    let known: HashSet<_> = request.known.into_iter().collect();
    let all = events(db)?;
    let confirmed: Vec<String> = all.iter().map(|e| e.id.clone()).collect();
    if confirmed.len() > 100_000 {
        return Err("Bluetooth sync history is too large.".into());
    }
    let mut missing = all
        .into_iter()
        .filter(|e| !known.contains(&e.id))
        .peekable();
    let mut outgoing = Vec::new();
    let mut size = 0;
    while let Some(e) = missing.peek() {
        let next = serde_json::to_vec(e).map_err(err)?.len() + 1;
        if outgoing.len() >= 50 || size + next > 8 * 1024 * 1024 {
            break;
        }
        size += next;
        outgoing.push(missing.next().unwrap());
    }
    if outgoing.is_empty() && missing.peek().is_some() {
        return Err("A note is too large for Bluetooth sync.".into());
    }
    Ok(Reply {
        version: 2,
        events: outgoing,
        known: confirmed,
        more: missing.peek().is_some(),
        error: None,
    })
}

#[cfg(target_os = "android")]
struct Android(tauri::plugin::PluginHandle<tauri::Wry>);
pub fn init() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("daybook-bluetooth")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            app.manage(Android(api.register_android_plugin(
                "com.daybook.desktop",
                "BluetoothPlugin",
            )?));
            #[cfg(not(target_os = "android"))]
            let _ = (app, api);
            Ok(())
        })
        .build()
}

static ERROR: Mutex<Option<String>> = Mutex::new(None);
#[tauri::command]
pub fn bt_status(db: State<Arc<Database>>) -> Result<Status, String> {
    #[cfg(target_os = "windows")]
    let enabled = windows_host::enabled();
    #[cfg(not(target_os = "windows"))]
    let enabled = false;
    Ok(Status {
        enabled,
        code: if enabled {
            setting(&db, "bt_code")?
        } else {
            None
        },
        peer: peer(&db)?.map(|p| Device {
            address: p.address,
            name: p.name,
        }),
        error: ERROR.lock().map_err(err)?.clone(),
    })
}
#[tauri::command]
pub async fn bt_enable(db: State<'_, Arc<Database>>, app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let db = db.inner().clone();
        tauri::async_runtime::spawn_blocking(move || {
            let code = setting(&db, "bt_code")?.unwrap_or_else(|| {
                uuid::Uuid::new_v4().simple().to_string()[..16].to_ascii_uppercase()
            });
            set(&db, "bt_code", &code)?;
            windows_host::start(db.clone(), app, code)?;
            set(&db, "bt_enabled", "1")?;
            *ERROR.lock().map_err(err)? = None;
            Ok(())
        })
        .await
        .map_err(err)?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (db, app);
        Err("Enable Bluetooth sync in the Windows app.".into())
    }
}
#[tauri::command]
pub fn bt_disable(db: State<Arc<Database>>) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    windows_host::stop();
    set(&db, "bt_enabled", "0")?;
    *ERROR.lock().map_err(err)? = None;
    Ok(())
}
#[tauri::command]
pub async fn bt_devices(app: tauri::AppHandle) -> Result<Vec<Device>, String> {
    #[cfg(target_os = "android")]
    {
        #[derive(Deserialize)]
        struct Devices {
            devices: Vec<Device>,
        }
        app.state::<Android>()
            .0
            .run_mobile_plugin_async::<Devices>("devices", serde_json::json!({}))
            .await
            .map(|v| v.devices)
            .map_err(err)
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Err("Choose your paired PC from Daybook on Android.".into())
    }
}
async fn request(
    app: &tauri::AppHandle,
    address: &str,
    exchange: Exchange,
) -> Result<Reply, String> {
    let payload = serde_json::to_string(&exchange).map_err(err)?;
    if payload.len() > MAX_FRAME {
        return Err("Sync batch is too large.".into());
    }
    #[cfg(target_os = "android")]
    {
        #[derive(Deserialize)]
        struct Response {
            payload: String,
        }
        let response = app
            .state::<Android>()
            .0
            .run_mobile_plugin_async::<Response>(
                "exchange",
                serde_json::json!({"address":address,"payload":payload,"service":SERVICE_ID}),
            )
            .await
            .map_err(err)?;
        if response.payload.len() > MAX_FRAME {
            return Err("Bluetooth response is too large.".into());
        }
        let reply: Reply = serde_json::from_str(&response.payload).map_err(err)?;
        check_version(reply.version)?;
        if let Some(error) = reply.error {
            return Err(error);
        }
        Ok(reply)
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, address, payload);
        Err("Start the transfer from your Android phone.".into())
    }
}
#[tauri::command]
pub async fn bt_pair(
    db: State<'_, Arc<Database>>,
    app: tauri::AppHandle,
    address: String,
    name: String,
    code: String,
) -> Result<(), String> {
    let code = normalize_code(&code)?;
    // Authenticate without transferring notes before remembering the device.
    request(
        &app,
        &address,
        Exchange {
            version: 2,
            code: code.clone(),
            events: vec![],
            known: events(&db)?.into_iter().map(|e| e.id).collect(),
        },
    )
    .await?;
    let value = Peer {
        address,
        name,
        code,
    };
    set(&db, "bt_peer", &serde_json::to_string(&value).map_err(err)?)
}
#[tauri::command]
pub fn bt_forget(db: State<Arc<Database>>) -> Result<(), String> {
    db.conn
        .lock()
        .map_err(err)?
        .execute("DELETE FROM sync_settings WHERE key='bt_peer'", [])
        .map_err(err)?;
    Ok(())
}
#[tauri::command]
pub async fn bt_sync(db: State<'_, Arc<Database>>, app: tauri::AppHandle) -> Result<(), String> {
    let peer = peer(&db)?.ok_or("Connect to your PC in Bluetooth sync first.")?;
    // Each peer gets all missing events, including imported events from a previous PC.
    // This transfer-local set is deliberately independent of the old network synced flag.
    let mut sent = HashSet::new();
    let mut handshake = true;
    for _ in 0..2000 {
        let all = events(&db)?;
        let mut outgoing = Vec::new();
        let mut size = 0;
        for e in all.iter().filter(|e| !handshake && !sent.contains(&e.id)) {
            let next = serde_json::to_vec(e).map_err(err)?.len() + 1;
            if outgoing.len() >= 50 || size + next > 8 * 1024 * 1024 {
                break;
            }
            size += next;
            outgoing.push(e.clone());
        }
        if !handshake && outgoing.is_empty() && all.iter().any(|e| !sent.contains(&e.id)) {
            return Err("A note is too large for Bluetooth sync.".into());
        }
        let reply = request(
            &app,
            &peer.address,
            Exchange {
                version: 2,
                code: peer.code.clone(),
                events: outgoing.clone(),
                known: all.into_iter().map(|e| e.id).collect(),
            },
        )
        .await?;
        handshake = false;
        sync::apply(&db, reply.events.clone())?;
        sent.extend(reply.known);
        for event in outgoing.into_iter().chain(reply.events) {
            sent.insert(event.id);
        }
        if !reply.more && events(&db)?.iter().all(|e| sent.contains(&e.id)) {
            return Ok(());
        }
    }
    Err("There is more history to transfer. Tap Sync now again.".into())
}
pub fn resume(db: Arc<Database>, app: tauri::AppHandle) {
    #[cfg(target_os = "windows")]
    if setting(&db, "bt_enabled").ok().flatten().as_deref() == Some("1") {
        std::thread::spawn(move || {
            let result = setting(&db, "bt_code").and_then(|code| {
                windows_host::start(db, app, code.ok_or("Bluetooth code is missing")?)
            });
            if let Err(e) = result {
                if let Ok(mut error) = ERROR.lock() {
                    *error = Some(e);
                }
            }
        });
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (db, app);
}

#[cfg(target_os = "windows")]
mod windows_host {
    use super::*;
    use windows::{
        core::{GUID, HSTRING},
        Devices::Bluetooth::Rfcomm::{RfcommServiceId, RfcommServiceProvider},
        Foundation::TypedEventHandler,
        Networking::Sockets::{
            SocketProtectionLevel, StreamSocket, StreamSocketListener,
            StreamSocketListenerConnectionReceivedEventArgs,
        },
        Storage::Streams::{DataReader, DataWriter},
        Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED},
    };
    struct Host {
        listener: StreamSocketListener,
        provider: RfcommServiceProvider,
    }
    static HOST: Mutex<Option<Host>> = Mutex::new(None);
    static ACTIVE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    static SOCKET: Mutex<Option<StreamSocket>> = Mutex::new(None);
    pub fn enabled() -> bool {
        HOST.lock().map(|h| h.is_some()).unwrap_or(false)
    }
    pub fn stop() {
        if let Ok(mut value) = HOST.lock() {
            if let Some(host) = value.take() {
                let _ = host.provider.StopAdvertising();
                let _ = host.listener.Close();
            }
        }
        if let Ok(socket) = SOCKET.lock() {
            if let Some(socket) = socket.as_ref() {
                let _ = socket.Close();
            }
        }
    }
    pub fn start(db: Arc<Database>, app: tauri::AppHandle, code: String) -> Result<(), String> {
        let mut guard = HOST.lock().map_err(err)?;
        if guard.is_some() {
            return Ok(());
        }
        unsafe {
            RoInitialize(RO_INIT_MULTITHREADED).map_err(err)?;
        }
        let id = RfcommServiceId::FromUuid(GUID::from_u128(0xcaf68c7b30f54df0b98b8c516ec9db32))
            .map_err(err)?;
        let provider = RfcommServiceProvider::CreateAsync(&id)
            .map_err(err)?
            .join()
            .map_err(|e| format!("Turn on Bluetooth on your PC, then try again. {e}"))?;
        let listener = StreamSocketListener::new().map_err(err)?;
        listener
            .ConnectionReceived(&TypedEventHandler::<
                StreamSocketListener,
                StreamSocketListenerConnectionReceivedEventArgs,
            >::new(move |_, args| {
                if let Some(args) = args.as_ref() {
                    let socket = args.Socket()?;
                    if ACTIVE.swap(true, std::sync::atomic::Ordering::SeqCst) {
                        let _ = socket.Close();
                        return Ok(());
                    }
                    if let Ok(mut active) = SOCKET.lock() {
                        *active = Some(socket.clone());
                    }
                    let (db, app, code) = (db.clone(), app.clone(), code.clone());
                    std::thread::spawn(move || {
                        // Closing the socket bounds a stalled or disconnected transfer.
                        let timed = socket.clone();
                        let (done_tx, done_rx) = std::sync::mpsc::channel::<()>();
                        std::thread::spawn(move || {
                            if done_rx
                                .recv_timeout(std::time::Duration::from_secs(60))
                                .is_err()
                            {
                                let _ = timed.Close();
                            }
                        });
                        let _ = serve(&socket, &db, &code, &app);
                        let _ = socket.Close();
                        let _ = done_tx.send(());
                        if let Ok(mut active) = SOCKET.lock() {
                            *active = None;
                        }
                        ACTIVE.store(false, std::sync::atomic::Ordering::SeqCst);
                    });
                }
                Ok(())
            }))
            .map_err(err)?;
        listener
            .BindServiceNameWithProtectionLevelAsync(
                &HSTRING::from(id.AsString().map_err(err)?),
                SocketProtectionLevel::BluetoothEncryptionWithAuthentication,
            )
            .map_err(err)?
            .join()
            .map_err(err)?;
        // Advertise only while enabled. OS pairing is performed in Bluetooth settings.
        if let Err(e) = provider.StartAdvertising(&listener) {
            let _ = listener.Close();
            return Err(format!("Cannot advertise Bluetooth sync: {e}"));
        }
        *guard = Some(Host { listener, provider });
        Ok(())
    }
    fn serve(
        socket: &StreamSocket,
        db: &Database,
        code: &str,
        app: &tauri::AppHandle,
    ) -> Result<(), String> {
        let reader =
            DataReader::CreateDataReader(&socket.InputStream().map_err(err)?).map_err(err)?;
        if reader.LoadAsync(4).map_err(err)?.join().map_err(err)? != 4 {
            return Err("Bluetooth disconnected.".into());
        }
        let mut prefix = [0; 4];
        reader.ReadBytes(&mut prefix).map_err(err)?;
        let size = u32::from_be_bytes(prefix) as usize;
        if size == 0 || size > MAX_FRAME {
            return Err("Bluetooth frame is too large.".into());
        }
        if reader
            .LoadAsync(size as u32)
            .map_err(err)?
            .join()
            .map_err(err)?
            != size as u32
        {
            return Err("Bluetooth transfer was interrupted.".into());
        }
        let mut bytes = vec![0; size];
        reader.ReadBytes(&mut bytes).map_err(err)?;
        let result = serde_json::from_slice::<Exchange>(&bytes)
            .map_err(err)
            .and_then(|request| respond(db, code, request));
        let success = result.is_ok();
        let reply = result.unwrap_or_else(|e| Reply {
            version: 2,
            events: vec![],
            known: vec![],
            more: false,
            error: Some(e),
        });
        let bytes = serde_json::to_vec(&reply).map_err(err)?;
        if bytes.len() > MAX_FRAME {
            return Err("Bluetooth response is too large.".into());
        }
        let writer =
            DataWriter::CreateDataWriter(&socket.OutputStream().map_err(err)?).map_err(err)?;
        writer
            .WriteBytes(&(bytes.len() as u32).to_be_bytes())
            .map_err(err)?;
        writer.WriteBytes(&bytes).map_err(err)?;
        writer.StoreAsync().map_err(err)?.join().map_err(err)?;
        writer.FlushAsync().map_err(err)?.join().map_err(err)?;
        if success {
            use tauri::Emitter;
            let _ = app.emit("sync-updated", ());
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn automatic_checks_send_only_versions_the_other_device_is_missing() {
        let root =
            std::env::temp_dir().join(format!("daybook-incremental-{}", uuid::Uuid::new_v4()));
        let pc_dir = root.join("pc");
        let phone_dir = root.join("phone");
        std::fs::create_dir_all(&pc_dir).unwrap();
        std::fs::create_dir_all(&phone_dir).unwrap();
        let pc = Database::open(&pc_dir).unwrap();
        let phone = Database::open(&phone_dir).unwrap();
        pc.save(crate::storage::Note {
            date: "2026-11-23".into(),
            body: "PC edit".into(),
            ..Default::default()
        })
        .unwrap();
        phone
            .save(crate::storage::Note {
                date: "2026-11-24".into(),
                body: "Phone edit".into(),
                ..Default::default()
            })
            .unwrap();
        let ids = |db: &Database| {
            events(db)
                .unwrap()
                .into_iter()
                .map(|e| e.id)
                .collect::<Vec<_>>()
        };
        let first = respond(
            &pc,
            "secret",
            Exchange {
                version: 2,
                code: "secret".into(),
                events: vec![],
                known: ids(&phone),
            },
        )
        .unwrap();
        assert_eq!(first.events.len(), 1);
        sync::apply(&phone, first.events).unwrap();
        let outgoing: Vec<_> = events(&phone)
            .unwrap()
            .into_iter()
            .filter(|e| !first.known.contains(&e.id))
            .collect();
        assert_eq!(outgoing.len(), 1);
        assert_eq!(outgoing[0].body, "Phone edit");
        let second = respond(
            &pc,
            "secret",
            Exchange {
                version: 2,
                code: "secret".into(),
                events: outgoing,
                known: ids(&phone),
            },
        )
        .unwrap();
        assert_eq!(second.known.len(), 2);
        assert!(second.events.is_empty());
        let check = respond(
            &pc,
            "secret",
            Exchange {
                version: 2,
                code: "secret".into(),
                events: vec![],
                known: ids(&phone),
            },
        )
        .unwrap();
        assert!(check.events.is_empty());
        assert!(!check.more);
        assert!(events(&phone)
            .unwrap()
            .iter()
            .all(|e| check.known.contains(&e.id)));
        drop(pc);
        drop(phone);
        std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn bluetooth_authentication_and_retry_preserve_notes() {
        let dir = std::env::temp_dir().join(format!("daybook-bluetooth-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = Database::open(&dir).unwrap();
        db.save(crate::storage::Note {
            date: "2026-11-23".into(),
            body: "PC original".into(),
            ..Default::default()
        })
        .unwrap();
        let incoming = Event {
            id: uuid::Uuid::new_v4().to_string(),
            date: "2026-11-24".into(),
            title: "Phone".into(),
            body: "Offline phone note".into(),
            updated_at: chrono::Utc::now().to_rfc3339(),
            parents: vec![],
            tags: vec!["phone".into()],
        };
        let request = |code: &str| Exchange {
            version: 2,
            code: code.into(),
            events: vec![incoming.clone()],
            known: vec![incoming.id.clone()],
        };
        assert!(respond(&db, "0123456789ABCDEF", request("bad")).is_err());
        assert_eq!(db.list().unwrap().len(), 1);
        let mut old = request("0123456789ABCDEF");
        old.version = 1;
        assert!(respond(&db, "0123456789ABCDEF", old).is_err());
        assert_eq!(db.list().unwrap().len(), 1);
        let reply = respond(&db, "0123456789ABCDEF", request("0123456789ABCDEF")).unwrap();
        assert_eq!(reply.events[0].body, "PC original");
        respond(&db, "0123456789ABCDEF", request("0123456789ABCDEF")).unwrap();
        assert_eq!(db.list().unwrap().len(), 2);
        assert_eq!(
            db.list()
                .unwrap()
                .iter()
                .find(|note| note.date == "2026-11-24")
                .unwrap()
                .tags,
            vec!["phone"]
        );
        assert_eq!(events(&db).unwrap().len(), 2);
        let mut tampered = request("0123456789ABCDEF");
        tampered.events[0].tags = vec!["changed".into()];
        assert!(respond(&db, "0123456789ABCDEF", tampered).is_err());
        let legacy: Reply =
            serde_json::from_str(r#"{"events":[],"more":false,"error":null}"#).unwrap();
        assert!(check_version(legacy.version).is_err());
        assert_eq!(
            normalize_code("0123-4567-89ab-cdef").unwrap(),
            "0123456789ABCDEF"
        );
        drop(db);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
