import { describe, expect, it } from 'vitest';
import { normalizeTags, validateBackup, type Note } from './notes';
import { filterNotes, yearActivity } from './activity';
const note = (date: string, tags: string[] = [], body = 'one two'): Note => ({
  date,
  tags,
  title: 'Memory',
  body,
  updated_at: '',
});
describe('journal organization', () => {
  it('normalizes tags, rejects oversized tags, and round-trips new and legacy backups', () => {
    expect(normalizeTags([' Work ', '#work', 'Personal   Ideas'])).toEqual([
      'personal ideas',
      'work',
    ]);
    expect(() => normalizeTags(['a'.repeat(33)])).toThrow();
    expect(() => normalizeTags(Array.from({ length: 21 }, (_, i) => `tag${i}`))).toThrow();
    const tagged = note('2026-11-30', ['work']);
    expect(validateBackup({ version: 2, notes: [tagged] })).toEqual([tagged]);
    expect(
      validateBackup({
        version: 1,
        notes: [{ date: '2020-01-01', title: 'Old', body: 'Content', updated_at: '' }],
      }),
    ).toHaveLength(1);
    expect(() => validateBackup({ version: 2, notes: [{ ...tagged, tags: [12] }] })).toThrow();
  });
  it('combines inclusive date boundaries and exact tag filters', () => {
    const notes = [
      note('2026-11-01', ['work']),
      note('2026-11-30', ['workshop']),
      note('2026-12-01', ['work']),
    ];
    expect(
      filterNotes(notes, { from: '2026-11-01', to: '2026-11-30', tag: 'work' }).map((n) => n.date),
    ).toEqual(['2026-11-01']);
    expect(filterNotes(notes, { from: '2026-12-01', to: '2026-11-01', tag: '' })).toEqual([]);
  });
  it('counts leap-year activity, word totals, and consecutive days without counting blank entries', () => {
    const result = yearActivity(
      [
        note('2024-02-28'),
        note('2024-02-29'),
        note('2024-03-01'),
        note('2024-03-04', [], ' '),
        note('2025-01-01'),
      ],
      2024,
    );
    expect(result.days).toHaveLength(366);
    expect(result.count).toBe(4); // A title is still a journal entry.
    expect(result.words).toBe(6);
    expect(result.longest).toBe(3);
    expect(
      yearActivity([{ ...note('2024-04-01'), title: '', body: '', tags: [] }], 2024).count,
    ).toBe(0);
    expect(result.days.find((day) => day.date === '2024-02-29')?.active).toBe(true);
  });
});
