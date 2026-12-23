import { invoke, isTauri } from '@tauri-apps/api/core';
import { Note, normalizeTags, validateBackup } from '../domain/notes';
const key = 'daybook-preview-v1';
export const native = isTauri();
export const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
export const desktop = native && !mobile;
const localHeadChanges = new Map<string, string[]>();
function latestLocalHeads(date: string, heads: string[] = []): string[] {
  let next = heads;
  for (let i = 0; i < 100; i++) {
    const replacement = localHeadChanges.get(date + ':' + JSON.stringify(next));
    if (!replacement) return next;
    next = replacement;
  }
  return next;
}
function all(): Note[] {
  return validateBackup({ version: 1, notes: JSON.parse(localStorage.getItem(key) || '[]') });
}
export const notes = {
  list: async (): Promise<Note[]> =>
    native
      ? invoke('list_notes')
      : Promise.resolve(all().sort((a, b) => b.date.localeCompare(a.date))),
  save: async (note: Note): Promise<Note> => {
    note = { ...note, tags: normalizeTags(note.tags || []) };
    if (native) {
      const parents = latestLocalHeads(note.date, note.sync_heads);
      const saved = await invoke<Note>('save_note', { note: { ...note, sync_heads: parents } });
      if (saved.sync_heads)
        localHeadChanges.set(note.date + ':' + JSON.stringify(parents), saved.sync_heads);
      window.dispatchEvent(new Event('daybook-saved'));
      return saved;
    }
    const saved = { ...note, updated_at: new Date().toISOString() };
    localStorage.setItem(
      key,
      JSON.stringify([...all().filter((n) => n.date !== note.date), saved]),
    );
    return saved;
  },
  search: async (query: string): Promise<Note[]> =>
    native
      ? invoke('search_notes', { query })
      : all()
          .filter((n) =>
            query
              .toLowerCase()
              .split(/\s+/)
              .filter(Boolean)
              .every((word) =>
                (n.title + ' ' + n.body + ' ' + (n.tags || []).join(' '))
                  .toLowerCase()
                  .includes(word),
              ),
          )
          .sort((a, b) => b.date.localeCompare(a.date)),
  backup: async (): Promise<string> =>
    native ? invoke('create_backup') : JSON.stringify({ version: 2, notes: all() }, null, 2),
  restore: async (content: string): Promise<number> => {
    const restored = validateBackup(JSON.parse(content));
    if (native) return invoke('restore_backup', { content });
    const merged = new Map(all().map((n) => [n.date, n]));
    const originalSize = merged.size;
    restored.forEach((n) => {
      if (!merged.has(n.date)) merged.set(n.date, n);
    });
    localStorage.setItem(key, JSON.stringify([...merged.values()]));
    return merged.size - originalSize;
  },
};
