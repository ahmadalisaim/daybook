// One timer and one transfer at a time. Saves debounce; failed connections back off.
export function automaticSync(options: { canRun: () => boolean; run: () => Promise<boolean> }) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false,
    paused = false,
    running = false,
    pending = false;
  let failures = 0,
    nextAllowedAt = 0;
  const request = (delay = 1200) => {
    if (stopped || paused) return;
    if (running) {
      pending = true;
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(() => void tick(), Math.max(delay, nextAllowedAt - Date.now()));
  };
  const tick = async () => {
    if (stopped || paused) return;
    if (!options.canRun()) {
      request(1000);
      return;
    }
    running = true;
    pending = false;
    let success = false;
    try {
      success = await options.run();
    } catch {
      /* A retry must survive unexpected failures. */
    }
    running = false;
    failures = success ? 0 : failures + 1;
    const delay = success
      ? pending
        ? 1200
        : 15000
      : [5000, 15000, 30000, 60000][Math.min(failures - 1, 3)];
    nextAllowedAt = success ? 0 : Date.now() + delay;
    request(delay);
  };
  return {
    request,
    pause() {
      paused = true;
      clearTimeout(timer);
    },
    resume() {
      if (stopped) return;
      paused = false;
      nextAllowedAt = 0;
      request(0);
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
