import { afterEach, expect, it, vi } from 'vitest';
import { automaticSync } from './automatic-sync';
afterEach(() => vi.useRealTimers());
it('syncs on opening and periodically, without overlapping transfers after saves', async () => {
  vi.useFakeTimers();
  let finish!: (value: boolean) => void;
  const run = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue(true);
  const sync = automaticSync({ canRun: () => true, run });
  sync.resume();
  await vi.advanceTimersByTimeAsync(0);
  sync.request();
  sync.request();
  await vi.advanceTimersByTimeAsync(2000);
  expect(run).toHaveBeenCalledTimes(1);
  finish(true);
  await vi.advanceTimersByTimeAsync(1200);
  expect(run).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(15000);
  expect(run).toHaveBeenCalledTimes(3);
  sync.stop();
});
it('backs off when the PC is unavailable, and recovers without a manual sync', async () => {
  vi.useFakeTimers();
  const run = vi
    .fn()
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(false)
    .mockResolvedValue(true);
  const sync = automaticSync({ canRun: () => true, run });
  sync.resume();
  await vi.advanceTimersByTimeAsync(0);
  sync.request(0);
  await vi.advanceTimersByTimeAsync(4999);
  expect(run).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(run).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(15000);
  expect(run).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(15000);
  expect(run).toHaveBeenCalledTimes(4);
  sync.stop();
});
it('pauses while hidden, resumes immediately, and stays stopped after an in-flight transfer', async () => {
  vi.useFakeTimers();
  let finish!: (value: boolean) => void;
  const run = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          finish = resolve;
        }),
    );
  const sync = automaticSync({ canRun: () => true, run });
  sync.resume();
  await vi.advanceTimersByTimeAsync(0);
  sync.pause();
  sync.request();
  await vi.advanceTimersByTimeAsync(60000);
  expect(run).toHaveBeenCalledTimes(1);
  sync.resume();
  await vi.advanceTimersByTimeAsync(0);
  sync.stop();
  finish(true);
  await vi.advanceTimersByTimeAsync(60000);
  expect(run).toHaveBeenCalledTimes(2);
});
it('waits for an existing manual operation before starting', async () => {
  vi.useFakeTimers();
  let available = false;
  const run = vi.fn().mockResolvedValue(true);
  const sync = automaticSync({ canRun: () => available, run });
  sync.resume();
  await vi.advanceTimersByTimeAsync(0);
  expect(run).not.toHaveBeenCalled();
  available = true;
  await vi.advanceTimersByTimeAsync(1000);
  expect(run).toHaveBeenCalledTimes(1);
  sync.stop();
});
