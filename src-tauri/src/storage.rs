use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Note {
    pub date: String,
    pub title: String,
    pub body: String,
    pub updated_at: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sync_heads: Vec<String>,
}
#[derive(Serialize, Deserialize)]
struct Backup {
    version: u32,
    notes: Vec<Note>,
}
pub struct Database {
    pub(crate) conn: Mutex<Connection>,
    dir: PathBuf,
}
pub(crate) fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
pub(crate) fn valid(n: &Note) -> Result<(), String> {
    validate_tags(&n.tags)?;
    if chrono::NaiveDate::parse_from_str(&n.date, "%Y-%m-%d")
        .map(|d| d.to_string() != n.date)
        .unwrap_or(true)
    {
        return Err("Invalid note date".into());
    }
    if n.body.len() > 10_000_000 || n.title.len() > 1000 {
        return Err("Note is too large".into());
    }
    Ok(())
}
pub(crate) fn validate_tags(tags: &[String]) -> Result<(), String> {
    if tags.len() > 20
        || tags.iter().any(|tag| {
            tag.trim().is_empty() || tag.chars().count() > 32 || tag.chars().any(char::is_control)
        })
    {
        return Err("Use up to 20 tags, with 1 to 32 characters each.".into());
    }
    Ok(())
}
pub(crate) fn normalize_tags(tags: &[String]) -> Vec<String> {
    let mut values: Vec<String> = tags
        .iter()
        .map(|tag| {
            tag.trim()
                .trim_start_matches('#')
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
                .to_lowercase()
        })
        .filter(|tag| !tag.is_empty())
        .collect();
    values.sort();
    values.dedup();
    values
}
impl Database {
    pub fn open(dir: &Path) -> Result<Self, String> {
        let mut c = Connection::open(dir.join("daybook.sqlite3")).map_err(err)?;
        c.execute_batch(
            "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;",
        )
        .map_err(err)?;
        let version: u32 = c
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .map_err(err)?;
        if version > 3 {
            return Err("This database was created by a newer Daybook version.".into());
        }
        if version == 0 {
            let tx = c.transaction().map_err(err)?;
            tx.execute_batch(include_str!("../migrations/001_initial.sql"))
                .map_err(err)?;
            tx.commit().map_err(err)?;
        }
        if version < 2 {
            let backups = dir.join("backups");
            std::fs::create_dir_all(&backups).map_err(err)?;
            let safety_copy = backups.join("before-sync-upgrade.sqlite3");
            if !safety_copy.exists() {
                c.backup(rusqlite::DatabaseName::Main, &safety_copy, None)
                    .map_err(err)?;
            }
            let tx = c.transaction().map_err(err)?;
            tx.execute_batch(include_str!("../migrations/002_sync.sql"))
                .map_err(err)?;
            tx.commit().map_err(err)?;
        }
        if version < 3 {
            let backups = dir.join("backups");
            std::fs::create_dir_all(&backups).map_err(err)?;
            let copy = backups.join("before-tags-upgrade.sqlite3");
            if !copy.exists() {
                c.backup(rusqlite::DatabaseName::Main, &copy, None)
                    .map_err(err)?;
            }
            let tx = c.transaction().map_err(err)?;
            tx.execute_batch(include_str!("../migrations/003_tags.sql"))
                .map_err(err)?;
            tx.commit().map_err(err)?;
        }
        crate::sync::bootstrap(&mut c)?;
        let db = Self {
            conn: Mutex::new(c),
            dir: dir.to_path_buf(),
        };
        db.snapshot()?;
        Ok(db)
    }
    fn snapshot(&self) -> Result<(), String> {
        let folder = self.dir.join("backups");
        std::fs::create_dir_all(&folder).map_err(err)?;
        let path = folder.join(format!(
            "daybook-{}.sqlite3",
            chrono::Local::now().format("%Y-%m-%d")
        ));
        if !path.exists() {
            self.conn
                .lock()
                .map_err(err)?
                .backup(rusqlite::DatabaseName::Main, &path, None)
                .map_err(err)?;
        }
        Ok(())
    }
    fn query(&self, sql: &str, arg: Option<&str>) -> Result<Vec<Note>, String> {
        let c = self.conn.lock().map_err(err)?;
        let mut s = c.prepare(sql).map_err(err)?;
        let map = |r: &rusqlite::Row<'_>| {
            Ok(Note {
                date: r.get(0)?,
                title: r.get(1)?,
                body: r.get(2)?,
                updated_at: r.get(3)?,
                tags: serde_json::from_str(&r.get::<_, String>(4)?)
                    .map_err(|_| rusqlite::Error::InvalidQuery)?,
                sync_heads: crate::sync::heads(&c, &r.get::<_, String>(0)?)
                    .map_err(|_| rusqlite::Error::InvalidQuery)?,
            })
        };
        let rows = if let Some(a) = arg {
            s.query_map([a], map).map_err(err)?
        } else {
            s.query_map([], map).map_err(err)?
        };
        rows.collect::<Result<Vec<_>, _>>().map_err(err)
    }
    pub fn list(&self) -> Result<Vec<Note>, String> {
        self.query(
            "SELECT date,title,body,updated_at,tags FROM notes ORDER BY date DESC",
            None,
        )
    }
    pub fn search(&self, q: &str) -> Result<Vec<Note>, String> {
        let tokens: Vec<String> = q
            .split_whitespace()
            .map(|s| format!("\"{}\"*", s.replace('"', "\"\"")))
            .collect();
        if tokens.is_empty() {
            return self.list();
        }
        self.query("SELECT n.date,n.title,n.body,n.updated_at,n.tags FROM notes n JOIN notes_fts f ON n.rowid=f.rowid WHERE notes_fts MATCH ?1 ORDER BY rank",Some(&tokens.join(" AND ")))
    }
    pub fn save(&self, mut n: Note) -> Result<Note, String> {
        n.tags = normalize_tags(&n.tags);
        valid(&n)?;
        self.snapshot()?;
        let mut c = self.conn.lock().map_err(err)?;
        let tx = c.transaction().map_err(err)?;
        let tags = serde_json::to_string(&n.tags).map_err(err)?;
        tx.execute("INSERT INTO revisions(date,title,body,saved_at,tags) SELECT date,title,body,updated_at,tags FROM notes WHERE date=?1 AND (title<>?2 OR body<>?3 OR tags<>?4)",params![n.date,n.title,n.body,tags]).map_err(err)?;
        n.updated_at = chrono::Utc::now().to_rfc3339();
        n.sync_heads = crate::sync::record(&tx, &n)?;
        tx.execute("INSERT INTO notes(date,title,body,updated_at,tags) VALUES(?1,?2,?3,?4,?5) ON CONFLICT(date) DO UPDATE SET title=excluded.title,body=excluded.body,updated_at=excluded.updated_at,tags=excluded.tags",params![n.date,n.title,n.body,n.updated_at,tags]).map_err(err)?;
        // A draft can have been based on an older head while another device synced.
        // Preserve that branch but keep the stored projection identical on every device.
        let leaves = crate::sync::heads(&tx, &n.date)?;
        if leaves.len() > 1 {
            tx.execute("UPDATE notes SET (title,body,updated_at,tags)=(SELECT title,body,updated_at,tags FROM sync_events WHERE id=?1) WHERE date=?2", params![leaves.last().unwrap(), n.date]).map_err(err)?;
        }
        tx.commit().map_err(err)?;
        Ok(n)
    }
    pub fn export(&self) -> Result<String, String> {
        serde_json::to_string_pretty(&Backup {
            version: 2,
            notes: self.list()?,
        })
        .map_err(err)
    }
    pub fn restore(&self, content: &str) -> Result<usize, String> {
        let mut b: Backup = serde_json::from_str(content).map_err(err)?;
        if b.version != 1 && b.version != 2 {
            return Err("Unsupported backup version".into());
        }
        let mut dates = std::collections::HashSet::new();
        for n in &mut b.notes {
            n.tags = normalize_tags(&n.tags);
            valid(n)?;
            if !dates.insert(&n.date) {
                return Err("Duplicate date in backup".into());
            }
        }
        self.snapshot()?;
        let mut c = self.conn.lock().map_err(err)?;
        let tx = c.transaction().map_err(err)?;
        let mut count = 0;
        for n in b.notes {
            count += tx
                .execute(
                    "INSERT OR IGNORE INTO notes(date,title,body,updated_at,tags) VALUES(?1,?2,?3,?4,?5)",
                    params![n.date, n.title, n.body, n.updated_at,serde_json::to_string(&n.tags).map_err(err)?],
                )
                .map_err(err)?;
        }
        tx.commit().map_err(err)?;
        crate::sync::bootstrap(&mut c)?;
        Ok(count)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn upgrades_v2_without_changing_old_notes_then_persists_searchable_tags_and_backups() {
        let dir = std::env::temp_dir().join(format!("daybook-tags-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        {
            let c = Connection::open(dir.join("daybook.sqlite3")).unwrap();
            c.execute_batch(include_str!("../migrations/001_initial.sql"))
                .unwrap();
            c.execute_batch(include_str!("../migrations/002_sync.sql"))
                .unwrap();
            c.execute("INSERT INTO notes(date,title,body,updated_at) VALUES('2026-11-30','Original','Old journal text','unchanged')",[]).unwrap();
            c.execute("INSERT INTO sync_events(id,date,title,body,updated_at,parents) VALUES('11111111-1111-4111-8111-111111111111','2026-11-30','Original','Old journal text','unchanged','[]')",[]).unwrap();
        }
        let db = Database::open(&dir).unwrap();
        let original = db.list().unwrap().remove(0);
        assert_eq!(original.body, "Old journal text");
        assert_eq!(original.updated_at, "unchanged");
        assert!(original.tags.is_empty());
        assert_eq!(
            original.sync_heads,
            vec!["11111111-1111-4111-8111-111111111111"]
        );
        assert!(dir.join("backups/before-tags-upgrade.sqlite3").exists());
        let safety = Connection::open(dir.join("backups/before-tags-upgrade.sqlite3")).unwrap();
        assert_eq!(
            safety
                .query_row("PRAGMA user_version", [], |row| row.get::<_, u32>(0))
                .unwrap(),
            2
        );
        drop(safety);
        assert_eq!(db.search("journal").unwrap().len(), 1);
        let tagged = db
            .save(Note {
                tags: vec![" #Work ".into(), "work".into(), "ideas".into()],
                ..original
            })
            .unwrap();
        assert_eq!(tagged.tags, vec!["ideas", "work"]);
        assert_eq!(db.search("ideas").unwrap().len(), 1);
        assert_eq!(db.list().unwrap()[0].tags, tagged.tags);
        let backup: Backup = serde_json::from_str(&db.export().unwrap()).unwrap();
        assert_eq!(backup.version, 2);
        assert_eq!(backup.notes[0].tags, tagged.tags);
        let import_dir = dir.join("import");
        std::fs::create_dir_all(&import_dir).unwrap();
        let imported = Database::open(&import_dir).unwrap();
        assert_eq!(imported.restore(&db.export().unwrap()).unwrap(), 1);
        assert_eq!(imported.list().unwrap()[0].tags, tagged.tags);
        drop(imported);
        let revision_tags: String = db
            .conn
            .lock()
            .unwrap()
            .query_row(
                "SELECT tags FROM revisions ORDER BY id DESC LIMIT 1",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(revision_tags, "[]");
        let events = crate::sync::read_events(&db.conn.lock().unwrap(), false).unwrap();
        assert!(events.iter().any(|event| event.tags == tagged.tags));
        drop(db);
        let db = Database::open(&dir).unwrap();
        assert_eq!(db.list().unwrap()[0].tags, vec!["ideas", "work"]);
        drop(db);
        std::fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn saves_searches_and_restores_atomically() {
        let dir = std::env::temp_dir().join(format!(
            "daybook-test-{}",
            chrono::Utc::now().timestamp_nanos_opt().unwrap()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        {
            let db = Database::open(&dir).unwrap();
            let n = Note {
                date: "2026-11-11".into(),
                title: "Walk".into(),
                body: "A quiet morning outside".into(),
                updated_at: String::new(),
                ..Note::default()
            };
            let n = db.save(n).unwrap();
            assert_eq!(db.search("quiet").unwrap().len(), 1);
            db.save(Note {
                body: "Evening coffee".into(),
                ..n
            })
            .unwrap();
            assert_eq!(db.search("quiet").unwrap().len(), 0);
            assert_eq!(db.search("coffee").unwrap().len(), 1);
            let backup = db.export().unwrap();
            assert_eq!(db.restore(&backup).unwrap(), 0);
            assert!(db
                .restore(
                    r#"{"version":1,"notes":[{"date":"bad","title":"","body":"","updated_at":""}]}"#
                )
                .is_err());
            assert_eq!(db.list().unwrap().len(), 1);
            let backup_copy: Backup = serde_json::from_str(&backup).unwrap();
            assert_eq!(backup_copy.notes[0].body, "Evening coffee");
            let revisions: usize = db
                .conn
                .lock()
                .unwrap()
                .query_row("SELECT count(*) FROM revisions", [], |r| r.get(0))
                .unwrap();
            assert_eq!(revisions, 1);
            let incoming = Note {
                date: "2020-01-01".into(),
                title: "New year".into(),
                body: "Hello journal".into(),
                updated_at: String::new(),
                ..Note::default()
            };
            let invalid = Note {
                date: "2020-02-30".into(),
                ..incoming.clone()
            };
            let broken = serde_json::to_string(&Backup {
                version: 1,
                notes: vec![incoming.clone(), invalid],
            })
            .unwrap();
            assert!(db.restore(&broken).is_err());
            assert_eq!(db.list().unwrap().len(), 1);
            let valid_import = serde_json::to_string(&Backup {
                version: 1,
                notes: vec![incoming],
            })
            .unwrap();
            assert_eq!(db.restore(&valid_import).unwrap(), 1);
            assert_eq!(db.search("journal").unwrap().len(), 1);
        }
        {
            let reopened = Database::open(&dir).unwrap();
            assert_eq!(reopened.search("coffee").unwrap().len(), 1);
        }
        assert!(dir.join("backups").read_dir().unwrap().next().is_some());
        std::fs::remove_dir_all(dir).unwrap();
    }
}
