ALTER TABLE notes ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';
ALTER TABLE revisions ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sync_events ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';
DROP TRIGGER notes_ai;
DROP TRIGGER notes_ad;
DROP TRIGGER notes_au;
DROP TABLE notes_fts;
CREATE VIRTUAL TABLE notes_fts USING fts5(title, body, tags, content='notes', content_rowid='rowid');
CREATE TRIGGER notes_ai AFTER INSERT ON notes BEGIN
  INSERT INTO notes_fts(rowid,title,body,tags) VALUES(new.rowid,new.title,new.body,new.tags);
END;
CREATE TRIGGER notes_ad AFTER DELETE ON notes BEGIN
  INSERT INTO notes_fts(notes_fts,rowid,title,body,tags) VALUES('delete',old.rowid,old.title,old.body,old.tags);
END;
CREATE TRIGGER notes_au AFTER UPDATE ON notes BEGIN
  INSERT INTO notes_fts(notes_fts,rowid,title,body,tags) VALUES('delete',old.rowid,old.title,old.body,old.tags);
  INSERT INTO notes_fts(rowid,title,body,tags) VALUES(new.rowid,new.title,new.body,new.tags);
END;
INSERT INTO notes_fts(notes_fts) VALUES('rebuild');
PRAGMA user_version=3;
