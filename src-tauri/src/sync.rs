use crate::storage::{err, valid, Database, Note};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use tauri::State;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Event {
    pub id: String,
    pub date: String,
    pub title: String,
    pub body: String,
    pub updated_at: String,
    pub parents: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<String>,
}

pub fn heads(c: &Connection, date: &str) -> Result<Vec<String>, String> {
    let mut stmt = c.prepare("SELECT e.id FROM sync_events e WHERE e.date=?1 AND NOT EXISTS (SELECT 1 FROM sync_parents p WHERE p.date=e.date AND p.parent_id=e.id) ORDER BY e.id").map_err(err)?;
    let result = stmt
        .query_map([date], |r| r.get(0))
        .map_err(err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(err)?;
    Ok(result)
}

fn insert(c: &Connection, event: &Event, synced: bool) -> Result<usize, String> {
    let inserted=c.execute("INSERT OR IGNORE INTO sync_events(id,date,title,body,updated_at,parents,synced,tags) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)", params![event.id,event.date,event.title,event.body,event.updated_at,serde_json::to_string(&event.parents).map_err(err)?,synced,serde_json::to_string(&event.tags).map_err(err)?]).map_err(err)?;
    if inserted > 0 {
        for parent in &event.parents {
            c.execute(
                "INSERT OR IGNORE INTO sync_parents(child_id,parent_id,date) VALUES(?1,?2,?3)",
                params![event.id, parent, event.date],
            )
            .map_err(err)?;
        }
    }
    Ok(inserted)
}

pub fn record(c: &Connection, note: &Note) -> Result<Vec<String>, String> {
    for parent in &note.sync_heads {
        let exists: bool = c
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sync_events WHERE id=?1 AND date=?2)",
                params![parent, note.date],
                |r| r.get(0),
            )
            .map_err(err)?;
        if !exists {
            return Err(
                "This note's sync history is no longer available. Reopen the note before saving."
                    .into(),
            );
        }
    }
    let event = Event {
        id: uuid::Uuid::new_v4().to_string(),
        date: note.date.clone(),
        title: note.title.clone(),
        body: note.body.clone(),
        updated_at: note.updated_at.clone(),
        parents: note.sync_heads.clone(),
        tags: note.tags.clone(),
    };
    insert(c, &event, false)?;
    Ok(vec![event.id])
}

pub fn bootstrap(c: &mut Connection) -> Result<(), String> {
    let mut stmt = c.prepare("SELECT date,title,body,updated_at,tags FROM notes n WHERE NOT EXISTS(SELECT 1 FROM sync_events e WHERE e.date=n.date)").map_err(err)?;
    let notes = stmt
        .query_map([], |r| {
            Ok(Note {
                date: r.get(0)?,
                title: r.get(1)?,
                body: r.get(2)?,
                updated_at: r.get(3)?,
                tags: serde_json::from_str(&r.get::<_, String>(4)?)
                    .map_err(|_| rusqlite::Error::InvalidQuery)?,
                ..Note::default()
            })
        })
        .map_err(err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(err)?;
    drop(stmt);
    let tx = c.transaction().map_err(err)?;
    for note in notes {
        record(&tx, &note)?;
    }
    tx.commit().map_err(err)
}

pub(crate) fn read_events(c: &Connection, pending: bool) -> Result<Vec<Event>, String> {
    let mut stmt = c.prepare("SELECT id,date,title,body,updated_at,parents,tags FROM sync_events WHERE ?1=0 OR synced=0 ORDER BY rowid").map_err(err)?;
    let result = stmt
        .query_map([pending], |r| {
            let json: String = r.get(5)?;
            Ok(Event {
                id: r.get(0)?,
                date: r.get(1)?,
                title: r.get(2)?,
                body: r.get(3)?,
                updated_at: r.get(4)?,
                parents: serde_json::from_str(&json).map_err(|_| rusqlite::Error::InvalidQuery)?,
                tags: serde_json::from_str(&r.get::<_, String>(6)?)
                    .map_err(|_| rusqlite::Error::InvalidQuery)?,
            })
        })
        .map_err(err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(err)?;
    Ok(result)
}

fn bind(db: &Database, account: &str) -> Result<(), String> {
    if account.len() > 500 || account.is_empty() {
        return Err("Invalid sync account".into());
    }
    let c = db.conn.lock().map_err(err)?;
    c.execute(
        "INSERT OR IGNORE INTO sync_settings(key,value) VALUES('account',?1)",
        [account],
    )
    .map_err(err)?;
    let existing: String = c
        .query_row(
            "SELECT value FROM sync_settings WHERE key='account'",
            [],
            |r| r.get(0),
        )
        .map_err(err)?;
    if existing != account {
        return Err("This local journal is linked to a different sync account. Sign in to the original account to keep journals separate.".into());
    }
    Ok(())
}

pub fn apply(db: &Database, events: Vec<Event>) -> Result<(), String> {
    if events.len() > 100_000 {
        return Err("Sync batch is too large".into());
    }
    for event in &events {
        valid(&Note {
            date: event.date.clone(),
            title: event.title.clone(),
            body: event.body.clone(),
            tags: event.tags.clone(),
            ..Note::default()
        })?;
        uuid::Uuid::parse_str(&event.id).map_err(err)?;
        if event.parents.len() > 1000
            || event
                .parents
                .iter()
                .any(|p| p == &event.id || uuid::Uuid::parse_str(p).is_err())
        {
            return Err("Invalid sync history".into());
        }
    }
    let mut c = db.conn.lock().map_err(err)?;
    let tx = c.transaction().map_err(err)?;
    let mut changed = HashSet::new();
    for event in &events {
        if insert(&tx, event, true)? > 0 {
            changed.insert(event.date.clone());
        } else {
            // An event id is immutable; a different payload must never replace it.
            let stored: (String, String, String, String, String, String) = tx
                .query_row(
                    "SELECT date,title,body,updated_at,parents,tags FROM sync_events WHERE id=?1",
                    [&event.id],
                    |r| {
                        Ok((
                            r.get(0)?,
                            r.get(1)?,
                            r.get(2)?,
                            r.get(3)?,
                            r.get(4)?,
                            r.get(5)?,
                        ))
                    },
                )
                .map_err(err)?;
            if stored
                != (
                    event.date.clone(),
                    event.title.clone(),
                    event.body.clone(),
                    event.updated_at.clone(),
                    serde_json::to_string(&event.parents).map_err(err)?,
                    serde_json::to_string(&event.tags).map_err(err)?,
                )
            {
                return Err(
                    "A sync event was modified unexpectedly; local notes were kept.".into(),
                );
            }
        }
    }
    for date in changed {
        let leaves = heads(&tx, &date)?;
        let winner = leaves.last().ok_or("Invalid cyclic note history")?;
        // Every concurrent leaf is retained. Both clients choose the same leaf until reviewed.
        tx.execute("INSERT INTO revisions(date,title,body,saved_at,tags) SELECT date,title,body,updated_at,tags FROM notes WHERE date=?1",[&date]).map_err(err)?;
        tx.execute("INSERT INTO notes(date,title,body,updated_at,tags) SELECT date,title,body,updated_at,tags FROM sync_events WHERE id=?1 ON CONFLICT(date) DO UPDATE SET title=excluded.title,body=excluded.body,updated_at=excluded.updated_at,tags=excluded.tags",[winner]).map_err(err)?;
    }
    tx.commit().map_err(err)
}

#[tauri::command]
pub fn sync_bind(db: State<std::sync::Arc<Database>>, account: String) -> Result<(), String> {
    bind(&db, &account)
}
#[tauri::command]
pub fn sync_pending(db: State<std::sync::Arc<Database>>) -> Result<Vec<Event>, String> {
    let c = db.conn.lock().map_err(err)?;
    read_events(&c, true)
}
#[tauri::command]
pub fn sync_ack(db: State<std::sync::Arc<Database>>, ids: Vec<String>) -> Result<(), String> {
    let mut c = db.conn.lock().map_err(err)?;
    let tx = c.transaction().map_err(err)?;
    for id in ids {
        tx.execute("UPDATE sync_events SET synced=1 WHERE id=?1", [id])
            .map_err(err)?;
    }
    tx.commit().map_err(err)
}
#[tauri::command]
pub fn sync_apply(db: State<std::sync::Arc<Database>>, events: Vec<Event>) -> Result<(), String> {
    apply(&db, events)
}
#[tauri::command]
pub fn sync_conflicts(db: State<std::sync::Arc<Database>>) -> Result<Vec<Event>, String> {
    let c = db.conn.lock().map_err(err)?;
    let events = read_events(&c, false)?;
    let mut conflicts = Vec::new();
    let mut by_date = std::collections::HashMap::new();
    for event in events {
        if !by_date.contains_key(&event.date) {
            by_date.insert(event.date.clone(), heads(&c, &event.date)?);
        }
        let leaves = &by_date[&event.date];
        if leaves.len() > 1 && leaves.contains(&event.id) {
            conflicts.push(event)
        }
    }
    Ok(conflicts)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn database(label: &str) -> (Database, std::path::PathBuf) {
        let dir =
            std::env::temp_dir().join(format!("daybook-sync-{label}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        (Database::open(&dir).unwrap(), dir)
    }
    #[test]
    fn typing_during_an_incoming_sync_keeps_both_branches_and_a_consistent_projection() {
        let (db, dir) = database("incoming-draft");
        let draft = db
            .save(Note {
                date: "2026-11-23".into(),
                body: "Original".into(),
                ..Default::default()
            })
            .unwrap();
        let remote = Event {
            id: uuid::Uuid::from_u128(u128::MAX).to_string(),
            date: draft.date.clone(),
            title: String::new(),
            body: "Incoming phone edit".into(),
            updated_at: chrono::Utc::now().to_rfc3339(),
            parents: draft.sync_heads.clone(),
            tags: vec![],
        };
        apply(&db, vec![remote]).unwrap();
        db.save(Note {
            body: "Unsynced desktop draft".into(),
            ..draft
        })
        .unwrap();
        let projected = db.list().unwrap().remove(0);
        assert_eq!(projected.body, "Incoming phone edit");
        assert_eq!(projected.sync_heads.len(), 2);
        let events = read_events(&db.conn.lock().unwrap(), false).unwrap();
        assert!(events.iter().any(|e| e.body == "Unsynced desktop draft"));
        drop(db);
        std::fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn concurrent_offline_edits_are_preserved_and_resolution_converges() {
        let (a, ad) = database("a");
        let (b, bd) = database("b");
        let original = a
            .save(Note {
                date: "2026-11-23".into(),
                body: "Original".into(),
                ..Note::default()
            })
            .unwrap();
        apply(&b, read_events(&a.conn.lock().unwrap(), false).unwrap()).unwrap();
        let bn = b.list().unwrap().remove(0);
        a.save(Note {
            body: "Windows offline edit".into(),
            tags: vec!["work".into()],
            ..original
        })
        .unwrap();
        b.save(Note {
            body: "Android offline edit".into(),
            tags: vec!["personal".into()],
            ..bn
        })
        .unwrap();
        let ae = read_events(&a.conn.lock().unwrap(), false).unwrap();
        let be = read_events(&b.conn.lock().unwrap(), false).unwrap();
        apply(&a, be).unwrap();
        apply(&b, ae).unwrap();
        assert_eq!(a.list().unwrap()[0].body, b.list().unwrap()[0].body);
        assert_eq!(a.list().unwrap()[0].tags, b.list().unwrap()[0].tags);
        assert_eq!(a.list().unwrap()[0].sync_heads.len(), 2);
        let resolved = a
            .save(Note {
                body: "Merged both edits".into(),
                tags: vec!["personal".into(), "work".into()],
                ..a.list().unwrap().remove(0)
            })
            .unwrap();
        assert_eq!(resolved.sync_heads.len(), 1);
        apply(&b, read_events(&a.conn.lock().unwrap(), false).unwrap()).unwrap();
        assert_eq!(b.list().unwrap()[0].body, "Merged both edits");
        assert_eq!(b.list().unwrap()[0].tags, vec!["personal", "work"]);
        assert_eq!(b.list().unwrap()[0].sync_heads.len(), 1);
        bind(&a, "project:user-a").unwrap();
        assert!(bind(&a, "project:user-b").is_err());
        drop(a);
        drop(b);
        std::fs::remove_dir_all(ad).unwrap();
        std::fs::remove_dir_all(bd).unwrap();
    }
}
