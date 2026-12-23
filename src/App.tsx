import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Search,
  CalendarDays,
  ArrowDownToLine,
  Archive,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Check,
  Circle,
  Eye,
  Pencil,
  Sun,
  Feather,
  Menu,
  Moon,
  SlidersHorizontal,
  X,
} from 'lucide-react';
const ReactMarkdown = lazy(() => import('react-markdown'));
import { emptyNote, localDate, Note, today } from './domain/notes';
import { desktop, native, mobile, notes } from './services/notes';
import TitleBar from './components/TitleBar';
import SyncPanel from './components/SyncPanel';
import DatePicker from './components/DatePicker';
import TagsEditor from './components/TagsEditor';
import ActivityPanel from './components/ActivityPanel';
import { filterNotes } from './domain/activity';
import { useTheme } from './services/theme';
import { useSidebarSwipe } from './components/useSidebarSwipe';
import { SyncVersion } from './services/sync';
import { invoke } from '@tauri-apps/api/core';

async function download(name: string, content: string, type: string) {
  if (native && mobile) {
    await invoke('share_text', { filename: name, content, mime: type });
    return;
  }
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const pretty = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(date + 'T12:00:00').toLocaleDateString(undefined, options);
export default function App() {
  const { dark, toggleTheme } = useTheme();
  const [from, setFrom] = useState(''),
    [to, setTo] = useState(''),
    [tag, setTag] = useState('');
  const [showFilters, setShowFilters] = useState(false),
    [searching, setSearching] = useState(false);
  const [entries, setEntries] = useState<Note[]>([]),
    [note, setNote] = useState<Note>(emptyNote(today())),
    [query, setQuery] = useState(''),
    [matches, setMatches] = useState<Note[]>([]),
    [preview, setPreview] = useState(false),
    [status, setStatus] = useState('Loading…'),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [journalOpen, setJournalOpen] = useState(false);
  const sidebarSwipe = useSidebarSwipe(journalOpen, () => setJournalOpen(false));
  const current = useRef(note),
    saved = useRef(JSON.stringify(note)),
    queue = useRef(Promise.resolve()),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    file = useRef<HTMLInputElement>(null);
  const refresh = async () => {
    const all = await notes.list();
    setEntries(all);
    return all;
  };
  useEffect(() => {
    let active = true;
    notes
      .list()
      .then((all) => {
        if (!active) return;
        setEntries(all);
        const n = all.find((n) => n.date === today()) || emptyNote(today());
        current.current = n;
        saved.current = JSON.stringify(n);
        setNote(n);
        setReady(true);
        setStatus('All changes saved');
      })
      .catch((e) => {
        if (active) {
          setError(String(e));
          setStatus('Could not open notes');
        }
      });
    return () => {
      active = false;
    };
  }, []);
  const persist = () => {
    clearTimeout(timer.current);
    const snapshot = current.current;
    if (JSON.stringify(snapshot) === saved.current) return queue.current;
    const run = queue.current.then(async () => {
      setStatus('Saving…');
      const result = await notes.save(snapshot);
      const updated = {
        ...snapshot,
        tags: result.tags || [],
        sync_heads: result.sync_heads,
        updated_at: result.updated_at,
      };
      saved.current = JSON.stringify(updated);
      if (current.current === snapshot) {
        current.current = updated;
        setNote(updated);
        setStatus('All changes saved');
        setError('');
      } else if (
        JSON.stringify(current.current.sync_heads) === JSON.stringify(snapshot.sync_heads)
      ) {
        current.current = { ...current.current, sync_heads: result.sync_heads };
        setNote(current.current);
      }
      await refresh();
      void result;
    });
    queue.current = run.catch((e) => {
      setError(String(e));
      setStatus('Save failed — retry available');
    });
    return run;
  };
  const edit = (patch: Partial<Note>) => {
    const next = { ...current.current, ...patch };
    current.current = next;
    setNote(next);
    setStatus('Unsaved changes');
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () => {
        void persist().catch(() => {});
      },
      mobile ? 200 : 600,
    );
  };
  const open = async (date: string) => {
    setBusy(true);
    try {
      await persist();
      const all = await refresh();
      const next = all.find((n) => n.date === date) || emptyNote(date);
      current.current = next;
      saved.current = JSON.stringify(next);
      setNote(next);
      setStatus('All changes saved');
      setPreview(false);
      setJournalOpen(false);
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      if (!query.trim()) {
        setMatches([]);
        setSearching(false);
        return;
      }
      setSearching(true);
      notes
        .search(query)
        .then((n) => {
          if (active) {
            setMatches(n);
            setSearching(false);
          }
        })
        .catch((e) => {
          if (active) {
            setError(String(e));
            setSearching(false);
          }
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [query, entries]);
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (JSON.stringify(current.current) !== saved.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    const keys = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === 's') {
        e.preventDefault();
        void persist().catch(() => {});
      }
    };
    window.addEventListener('beforeunload', handler);
    window.addEventListener('keydown', keys);
    const backgroundSave = () => {
      if (document.visibilityState === 'hidden') void persist().catch(() => {});
    };
    const focusSave = () => {
      void persist().catch(() => {});
    };
    document.addEventListener('visibilitychange', backgroundSave);
    window.addEventListener('pagehide', focusSave);
    window.addEventListener('blur', focusSave);
    window.addEventListener('daybook-background', focusSave);
    return () => {
      window.removeEventListener('beforeunload', handler);
      window.removeEventListener('keydown', keys);
      document.removeEventListener('visibilitychange', backgroundSave);
      window.removeEventListener('pagehide', focusSave);
      window.removeEventListener('blur', focusSave);
      window.removeEventListener('daybook-background', focusSave);
    };
  }, []);
  useEffect(() => {
    if (!desktop) return;
    let dispose: (() => void) | undefined;
    let ended = false;
    import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
      const off = await getCurrentWindow().onCloseRequested(async (e) => {
        e.preventDefault();
        try {
          await persist();
          await getCurrentWindow().destroy();
        } catch {
          /* Stay open so the user can retry. */
        }
      });
      if (ended) off();
      else dispose = off;
    });
    return () => {
      ended = true;
      dispose?.();
    };
  }, []);
  const shift = (amount: number) => {
    const d = new Date(note.date + 'T12:00:00');
    d.setDate(d.getDate() + amount);
    void open(localDate(d));
  };
  const backup = async () => {
    try {
      await persist();
      await download(`daybook-backup-${today()}.json`, await notes.backup(), 'application/json');
      setMessage(
        mobile
          ? 'Choose an app to save or share your backup.'
          : 'Backup downloaded. Keep it somewhere safe.',
      );
    } catch (e) {
      setError(String(e));
    }
  };
  const restore = async (f: File) => {
    setBusy(true);
    try {
      await persist();
      const count = await notes.restore(await f.text());
      await refresh();
      setMessage(`Backup imported (${count} entries processed). Existing dates were kept.`);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
      if (file.current) file.current.value = '';
    }
  };
  const filtered = !!(query.trim() || from || to || tag);
  const allTags = [...new Set(entries.flatMap((entry) => entry.tags || []))].sort();
  const visible = filterNotes(query.trim() ? matches : entries, { from, to, tag });
  const words = note.body.trim() ? note.body.trim().split(/\s+/).length : 0;
  const synced = async () => {
    const all = await refresh();
    if (JSON.stringify(current.current) !== saved.current) return;
    const updated = all.find((n) => n.date === current.current.date);
    if (updated) {
      current.current = updated;
      saved.current = JSON.stringify(updated);
      setNote(updated);
    }
  };
  const resolve = async (version: SyncVersion, heads: string[]) => {
    await persist();
    await notes.save({
      date: version.date,
      title: version.title,
      body: version.body,
      tags: version.tags || [],
      updated_at: version.updated_at,
      sync_heads: heads,
    });
    await open(version.date);
  };
  if (!ready && !error) {
    return (
      <>
        <TitleBar />
        <div className="startup startup-window" role="status">
          <div className="startup-brand">Daybook.</div>
          <p>Opening your journal…</p>
        </div>
      </>
    );
  }
  return (
    <>
      <TitleBar />
      <div className={'app' + (mobile ? ' mobile-app' : '') + (journalOpen ? ' journal-open' : '')}>
        {journalOpen && (
          <button
            className="journal-scrim"
            aria-label="Close journal navigation"
            onClick={() => setJournalOpen(false)}
          />
        )}
        <aside className="rail" {...sidebarSwipe}>
          <button
            className="journal-dismiss"
            aria-label="Close journal"
            onClick={() => setJournalOpen(false)}
          >
            <X size={20} />
          </button>
          <div className="brand">
            <span className="brand-icon">
              <BookOpen size={21} />
            </span>
            Daybook<span className="brand-dot">.</span>
          </div>
          <div className="rail-caption">A little space for every day.</div>
          <button
            className="today-button"
            disabled={!ready || busy}
            onClick={() => void open(today())}
          >
            <Sun size={17} /> Today’s note <span>↗</span>
          </button>
          <label className="search">
            <Search size={16} />
            <input
              aria-label="Search notes"
              placeholder="Find a thought…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="search-tools">
            <button aria-expanded={showFilters} onClick={() => setShowFilters((value) => !value)}>
              <SlidersHorizontal size={13} /> Filters{(from || to || tag) && <i />}
            </button>
            {filtered && (
              <button
                onClick={() => {
                  setFrom('');
                  setTo('');
                  setTag('');
                  setQuery('');
                }}
              >
                Clear search
              </button>
            )}
          </div>
          {showFilters && (
            <section className="search-filters" aria-label="Search filters">
              <div className="date-range">
                <DatePicker
                  label="Search from date"
                  buttonText={from ? undefined : 'From date'}
                  value={from || today()}
                  noteDates={entries.map((entry) => entry.date)}
                  disabled={false}
                  onSelect={async (date) => {
                    setFrom(date);
                    return true;
                  }}
                />
                <span>to</span>
                <DatePicker
                  label="Search to date"
                  buttonText={to ? undefined : 'To date'}
                  value={to || today()}
                  noteDates={entries.map((entry) => entry.date)}
                  disabled={false}
                  onSelect={async (date) => {
                    setTo(date);
                    return true;
                  }}
                />
              </div>
              {(from || to) && (
                <button
                  className="reset-dates"
                  onClick={() => {
                    setFrom('');
                    setTo('');
                  }}
                >
                  Reset dates
                </button>
              )}
              {from && to && from > to && (
                <p className="filter-error" role="alert">
                  Start date must be before the end date.
                </p>
              )}
              <div className="tag-filters" role="group" aria-label="Filter by tag">
                <button aria-pressed={!tag} onClick={() => setTag('')}>
                  All tags
                </button>
                {allTags.map((value) => (
                  <button key={value} aria-pressed={tag === value} onClick={() => setTag(value)}>
                    #{value}
                  </button>
                ))}
              </div>
            </section>
          )}
          <div className="list-heading">
            {filtered ? 'SEARCH RESULTS' : 'YOUR JOURNAL'}
            <span>{visible.length.toString().padStart(2, '0')}</span>
          </div>
          <nav className="entries">
            {visible.map((n) => (
              <button
                className={'entry ' + (n.date === note.date ? 'active' : '')}
                key={n.date}
                disabled={busy}
                onClick={() => void open(n.date)}
              >
                <div className="entry-date">
                  {pretty(n.date, { month: 'short', day: 'numeric' })}
                  <span>{pretty(n.date, { weekday: 'short' })}</span>
                </div>
                <strong>{n.title || 'Untitled day'}</strong>
                {!!n.tags?.length && (
                  <span className="entry-tags">
                    {n.tags
                      .slice(0, 2)
                      .map((value) => `#${value}`)
                      .join(' ')}
                    {n.tags.length > 2 ? ` +${n.tags.length - 2}` : ''}
                  </span>
                )}
                <p>{n.body.replace(/[#*>`_]/g, '').slice(0, 70) || 'A fresh page'}</p>
              </button>
            ))}
            {!visible.length && (
              <div className="empty-list">
                {searching
                  ? 'Searching your journal…'
                  : filtered
                    ? 'No matching notes. Try another word, tag, or date range.'
                    : 'Your story starts today. Write your first note.'}
              </div>
            )}
          </nav>
          <div className="rail-bottom">
            <ActivityPanel notes={entries} currentDate={note.date} onSelect={open} />
            <button
              className="theme-toggle"
              aria-label="Dark mode"
              aria-pressed={dark}
              onClick={toggleTheme}
            >
              <Moon size={16} />
              <span>Dark mode</span>
              <i className="theme-switch">
                <i />
              </i>
            </button>
            <SyncPanel beforeSync={persist} onSynced={synced} onResolve={resolve} />
            <button disabled={!ready || busy} onClick={() => void backup()}>
              <Archive size={16} /> Back up notes
            </button>
            <button disabled={!ready || busy} onClick={() => file.current?.click()}>
              <RotateCcw size={16} /> Import backup
            </button>
            <input
              ref={file}
              hidden
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                if (e.target.files?.[0]) void restore(e.target.files[0]);
              }}
            />
            <div className="local-label">
              <span />
              {native ? 'Private. Offline. Yours.' : 'Browser preview · stored in this browser'}
            </div>
          </div>
        </aside>
        <main>
          <header className="topbar">
            <span>
              <button
                className="journal-toggle"
                aria-label="Open journal"
                onClick={() => setJournalOpen(true)}
              >
                <Menu size={20} />
              </button>
              <CalendarDays size={15} /> My daily journal
            </span>
            <div>
              <button
                title="Previous day"
                aria-label="Previous day"
                disabled={!ready || busy}
                onClick={() => shift(-1)}
              >
                <ChevronLeft size={17} />
              </button>
              <DatePicker
                value={note.date}
                disabled={!ready || busy}
                noteDates={entries.map((entry) => entry.date)}
                onSelect={open}
              />
              <button
                title="Next day"
                aria-label="Next day"
                disabled={!ready || busy}
                onClick={() => shift(1)}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </header>
          {error && (
            <div className="alert" role="alert">
              {error}
              <button onClick={() => void persist().catch(() => {})}>Retry save</button>
            </div>
          )}
          {message && (
            <div className="notice" role="status">
              {message}
              <button onClick={() => setMessage('')}>Dismiss</button>
            </div>
          )}
          <section className="paper">
            <div className="eyebrow">
              <span className="tiny-line" />
              {pretty(note.date, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              })}
              {note.date === today() && <b>TODAY</b>}
            </div>
            <input
              className="title"
              aria-label="Note title"
              placeholder="A day worth remembering"
              value={note.title}
              disabled={!ready || busy}
              maxLength={1000}
              onChange={(e) => edit({ title: e.target.value })}
            />
            <TagsEditor
              key={note.date}
              tags={note.tags || []}
              disabled={!ready || busy}
              onChange={(tags) => edit({ tags })}
            />
            <div className="editor-toolbar">
              <div className="tabs">
                <button className={!preview ? 'selected' : ''} onClick={() => setPreview(false)}>
                  <Pencil size={14} /> Write
                </button>
                <button className={preview ? 'selected' : ''} onClick={() => setPreview(true)}>
                  <Eye size={15} /> Preview
                </button>
              </div>
              <button
                className="export"
                disabled={!ready}
                onClick={() =>
                  void download(
                    `${note.date}.md`,
                    `# ${note.title || note.date}\n\n${note.body}\n`,
                    'text/markdown',
                  ).catch((e) => setError(String(e)))
                }
              >
                <ArrowDownToLine size={15} /> Export
              </button>
            </div>
            {preview ? (
              <article className="markdown">
                <Suspense fallback={<p role="status">Preparing preview…</p>}>
                  <ReactMarkdown>{note.body || '*Your thoughts will appear here.*'}</ReactMarkdown>
                </Suspense>
              </article>
            ) : (
              <textarea
                aria-label="Note content"
                className="editor"
                placeholder={
                  'What’s on your mind today?\n\nA thought, a small win, something to remember…'
                }
                value={note.body}
                disabled={!ready || busy}
                onChange={(e) => edit({ body: e.target.value })}
              />
            )}
            <div className="writing-hint">
              <Feather size={15} />
              <span>A few words are enough. This space is yours.</span>
            </div>
          </section>
          <footer>
            <span className="save-status" role="status">
              {status === 'All changes saved' ? <Check size={14} /> : <Circle size={11} />} {status}
            </span>
            <span>
              {words} {words === 1 ? 'word' : 'words'}
              <i /> Markdown supported <i /> Ctrl + S
            </span>
          </footer>
        </main>
      </div>
    </>
  );
}
