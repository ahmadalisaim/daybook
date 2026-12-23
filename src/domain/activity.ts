import { localDate, Note } from './notes';
export const wordCount = (body: string) => (body.trim() ? body.trim().split(/\s+/).length : 0);
export const hasContent = (note: Note) =>
  !!(note.title.trim() || note.body.trim() || note.tags?.length);
export function filterNotes(
  notes: Note[],
  filters: { from: string; to: string; tag: string },
): Note[] {
  return notes.filter(
    (note) =>
      (!filters.from || note.date >= filters.from) &&
      (!filters.to || note.date <= filters.to) &&
      (!filters.tag || (note.tags || []).includes(filters.tag)),
  );
}
export function yearActivity(notes: Note[], year: number) {
  const byDate = new Map(
    notes
      .filter((note) => hasContent(note) && note.date.startsWith(`${year}-`))
      .map((note) => [note.date, note]),
  );
  const days: { date: string; words: number; active: boolean; level: number }[] = [];
  let streak = 0,
    longest = 0,
    total = 0;
  const cursor = new Date(`${year}-01-01T12:00:00`);
  while (cursor.getFullYear() === year) {
    const date = localDate(cursor),
      note = byDate.get(date),
      words = note ? wordCount(note.body) : 0;
    streak = note ? streak + 1 : 0;
    longest = Math.max(longest, streak);
    total += words;
    days.push({
      date,
      words,
      active: !!note,
      level: !note ? 0 : words < 100 ? 1 : words < 300 ? 2 : words < 700 ? 3 : 4,
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  const offset = (new Date(`${year}-01-01T12:00:00`).getDay() + 6) % 7;
  return { days, offset, count: byDate.size, words: total, longest };
}
