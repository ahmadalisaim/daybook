import { describe, expect, it } from 'vitest';
import { localDate, validateBackup } from './notes';
describe('backup validation', () => {
  const note = {
    date: '2026-11-11',
    title: 'Morning',
    body: 'Walk outside',
    updated_at: '2026-11-11T12:00:00Z',
  };
  it('round-trips note content', () =>
    expect(validateBackup({ version: 1, notes: [note] })).toEqual([note]));
  it('rejects impossible dates', () =>
    expect(() =>
      validateBackup({ version: 1, notes: [{ ...note, date: '2026-02-30' }] }),
    ).toThrow());
  it('rejects duplicate dates rather than discarding content', () =>
    expect(() => validateBackup({ version: 1, notes: [note, note] })).toThrow());
  it('rejects wrong formats and broken bodies', () => {
    expect(() => validateBackup({ version: 3, notes: [] })).toThrow();
    expect(() => validateBackup({ version: 1, notes: [{ ...note, body: null }] })).toThrow();
  });
  it('uses the local calendar date', () =>
    expect(localDate(new Date(2026, 10, 11, 0, 5))).toBe('2026-11-11'));
});
