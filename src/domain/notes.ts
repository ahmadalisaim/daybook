export interface Note {
  date: string;
  title: string;
  body: string;
  updated_at: string;
  sync_heads?: string[];
  tags?: string[];
}
export const today = () => localDate(new Date());
export function localDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const emptyNote = (date: string): Note => ({ date, title: '', body: '', updated_at: '' });
export function validateBackup(value: unknown): Note[] {
  const b = value as { version?: number; notes?: unknown[] };
  if (!b || (b.version !== 1 && b.version !== 2) || !Array.isArray(b.notes))
    throw new Error('This is not a Daybook backup.');
  const dates = new Set<string>();
  return b.notes.map((raw) => {
    const n = raw as Note;
    if (
      !n ||
      typeof n.date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(n.date) ||
      Number.isNaN(Date.parse(n.date)) ||
      new Date(n.date).toISOString().slice(0, 10) !== n.date ||
      typeof n.title !== 'string' ||
      typeof n.body !== 'string' ||
      typeof n.updated_at !== 'string' ||
      dates.has(n.date)
    )
      throw new Error('The backup contains invalid or duplicate notes.');
    if (
      n.tags !== undefined &&
      (!Array.isArray(n.tags) || n.tags.some((tag) => typeof tag !== 'string'))
    )
      throw new Error('The backup contains invalid tags.');
    const tags = normalizeTags(n.tags || []);
    dates.add(n.date);
    return {
      date: n.date,
      title: n.title,
      body: n.body,
      updated_at: n.updated_at,
      ...(tags.length ? { tags } : {}),
    };
  });
}
export function normalizeTags(tags: string[]): string[] {
  const result = [
    ...new Set(
      tags
        .map((tag) => tag.trim().replace(/^#+/, '').trim().replace(/\s+/g, ' ').toLowerCase())
        .filter(Boolean),
    ),
  ].sort();
  if (
    result.length > 20 ||
    result.some((tag) => [...tag].length > 32 || /[\x00-\x1f\x7f]/.test(tag))
  )
    throw new Error('Use up to 20 tags, with 1 to 32 characters each.');
  return result;
}
