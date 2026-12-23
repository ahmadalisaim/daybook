import { useEffect, useRef, useState } from 'react';
import { Bluetooth, RefreshCw, X } from 'lucide-react';
import { desktop, native } from '../services/notes';
import { BluetoothDevice, syncApi, SyncStatus, SyncVersion } from '../services/sync';
import { automaticSync } from '../services/automatic-sync';

interface Props {
  beforeSync: () => Promise<void>;
  onSynced: () => Promise<void>;
  onResolve: (version: SyncVersion, heads: string[]) => Promise<void>;
}
export default function SyncPanel(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null),
    callbacks = useRef(props),
    running = useRef(false);
  callbacks.current = props;
  const [status, setStatus] = useState<SyncStatus>({
    enabled: false,
    code: null,
    peer: null,
    error: null,
  });
  const [devices, setDevices] = useState<BluetoothDevice[]>([]),
    [address, setAddress] = useState(''),
    [code, setCode] = useState(''),
    [error, setError] = useState(''),
    [info, setInfo] = useState(''),
    [automaticError, setAutomaticError] = useState(''),
    [busy, setBusy] = useState(false),
    [conflicts, setConflicts] = useState<SyncVersion[]>([]),
    [last, setLast] = useState('');
  const reload = async () => {
    const value = await syncApi.status();
    setStatus(value);
    setConflicts(await syncApi.conflicts());
    if (value.error) setError(value.error);
  };
  const automatic = useRef<ReturnType<typeof automaticSync> | null>(null);
  const attempt = useRef<() => Promise<boolean>>(async () => false);
  const perform = async (action: () => Promise<void>, quiet = false): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError('');
    if (!quiet) setInfo('');
    try {
      await action();
      await reload();
      setAutomaticError('');
      return true;
    } catch (e) {
      if (quiet) setAutomaticError(String(e));
      else setError(String(e));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  const syncNow = (quiet = false) =>
    perform(async () => {
      await callbacks.current.beforeSync();
      await syncApi.exchange();
      await callbacks.current.onSynced();
      setLast(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      if (!quiet) setInfo('Notes synced over Bluetooth.');
    }, quiet);
  attempt.current = () => syncNow(true);
  useEffect(() => {
    if (!native || desktop || !status.peer) return;
    const scheduler = automaticSync({
      canRun: () => !running.current && document.visibilityState === 'visible',
      run: () => attempt.current(),
    });
    automatic.current = scheduler;
    const saved = () => scheduler.request();
    const foreground = () => scheduler.resume();
    const background = () => scheduler.pause();
    const visibility = () => (document.visibilityState === 'visible' ? foreground() : background());
    window.addEventListener('daybook-saved', saved);
    window.addEventListener('focus', foreground);
    window.addEventListener('daybook-foreground', foreground);
    window.addEventListener('daybook-background', background);
    document.addEventListener('visibilitychange', visibility);
    visibility();
    return () => {
      scheduler.stop();
      automatic.current = null;
      window.removeEventListener('daybook-saved', saved);
      window.removeEventListener('focus', foreground);
      window.removeEventListener('daybook-foreground', foreground);
      window.removeEventListener('daybook-background', background);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [status.peer?.address]);
  useEffect(() => {
    if (!native) return;
    let ended = false,
      off: (() => void) | undefined;
    void reload().catch((e) => setError(String(e)));
    void import('@tauri-apps/api/event').then(async ({ listen }) => {
      const stop = await listen('sync-updated', () => {
        void callbacks.current
          .onSynced()
          .then(reload)
          .catch((e) => setError(String(e)));
      });
      if (ended) stop();
      else off = stop;
    });
    return () => {
      ended = true;
      off?.();
    };
  }, []);
  const resolve = (version: SyncVersion) =>
    perform(async () => {
      await callbacks.current.onResolve(
        version,
        conflicts.filter((v) => v.date === version.date).map((v) => v.id),
      );
      setInfo('Kept your chosen version. It will sync when both devices are available.');
      automatic.current?.request();
    });
  return (
    <>
      <button
        className="sync-button"
        onClick={() => {
          dialog.current?.showModal();
          if (native) void reload().catch((e) => setError(String(e)));
        }}
      >
        <Bluetooth size={16} />
        <span>
          {busy ? 'Syncing…' : conflicts.length ? 'Review sync changes' : 'Bluetooth sync'}
        </span>
      </button>
      <dialog ref={dialog} className="sync-dialog" aria-labelledby="sync-heading">
        <header>
          <div>
            <h2 id="sync-heading">Sync nearby.</h2>
            <p>Your notes, directly over Bluetooth.</p>
          </div>
          <button aria-label="Close sync settings" onClick={() => dialog.current?.close()}>
            <X size={20} />
          </button>
        </header>
        {!native ? (
          <p>
            Bluetooth sync is available in the installed Windows and Android apps. Browser preview
            notes stay in this browser.
          </p>
        ) : (
          <>
            <p>
              Pair your phone and PC in their Bluetooth settings. Keep Daybook open on both devices
              and stay nearby. Wi-Fi and internet are not needed.
            </p>
            {desktop ? (
              <>
                <h3>{status.enabled ? 'Ready for your phone' : 'Allow your phone to sync'}</h3>
                {status.enabled ? (
                  <>
                    <label>
                      Enter this code in Daybook on your phone
                      <input
                        aria-label="PC Bluetooth code"
                        readOnly
                        value={status.code?.match(/.{1,4}/g)?.join('-') || ''}
                      />
                    </label>
                    <p>
                      On Android, choose this PC and enter the code once. Notes sync automatically
                      while Daybook is open on your phone and this PC is nearby.
                    </p>
                    <button
                      className="sync-secondary"
                      disabled={busy}
                      onClick={() => void perform(syncApi.disable)}
                    >
                      Turn off Bluetooth sync
                    </button>
                  </>
                ) : (
                  <button
                    className="sync-primary"
                    disabled={busy}
                    onClick={() => void perform(syncApi.enable)}
                  >
                    Enable Bluetooth sync
                  </button>
                )}
              </>
            ) : (
              <>
                {status.peer ? (
                  <>
                    <h3>Paired with {status.peer.name}</h3>
                    <p role="status">
                      {automaticError
                        ? 'Waiting for your PC. Automatic sync will retry; your notes are saved here.'
                        : 'Automatic sync is on while this app is open.'}
                    </p>
                    <button className="sync-primary" disabled={busy} onClick={() => void syncNow()}>
                      <RefreshCw size={14} /> Sync now
                    </button>
                    <button
                      className="sync-secondary"
                      disabled={busy}
                      onClick={() =>
                        void perform(async () => {
                          await syncApi.forget();
                          setLast('');
                          setCode('');
                          setAutomaticError('');
                        })
                      }
                    >
                      Forget this PC
                    </button>
                  </>
                ) : (
                  <>
                    <h3>Choose your PC</h3>
                    <button
                      className="sync-secondary"
                      disabled={busy}
                      onClick={() =>
                        void perform(async () => {
                          const found = await syncApi.devices();
                          setDevices(found);
                          setAddress(found[0]?.address || '');
                          if (!found.length)
                            setInfo(
                              'No paired devices yet. Pair your PC in Android Bluetooth settings, then refresh this list.',
                            );
                        })
                      }
                    >
                      Show paired devices
                    </button>
                    {!!devices.length && (
                      <label>
                        Paired PC
                        <select
                          aria-label="Paired PC"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                        >
                          {devices.map((d) => (
                            <option value={d.address} key={d.address}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label>
                      Code from Daybook on Windows
                      <input
                        aria-label="Bluetooth code"
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        placeholder="XXXX-XXXX-XXXX-XXXX"
                        autoCapitalize="characters"
                        autoCorrect="off"
                        spellCheck={false}
                        maxLength={24}
                      />
                    </label>
                    <button
                      className="sync-primary"
                      disabled={busy || !address || !code.trim()}
                      onClick={() =>
                        void perform(async () => {
                          const device = devices.find((d) => d.address === address);
                          if (!device) return;
                          await callbacks.current.beforeSync();
                          await syncApi.pair(device, code);
                          setCode('');
                          setInfo('PC connected. Notes will sync automatically.');
                        })
                      }
                    >
                      Connect to PC
                    </button>
                  </>
                )}
                {last && <p className="sync-indicator">Last synced at {last}</p>}
              </>
            )}
            <p>
              Notes always save on this device. Keep both apps open for automatic Bluetooth sync.
              Sync pauses when the phone app is in the background and resumes when you return.
            </p>
            {!!conflicts.length && (
              <>
                <h3>Choose a version to keep</h3>
                <p>
                  The same day was edited on both devices. Both versions are preserved for review.
                </p>
                {conflicts.map((v) => (
                  <div className="sync-version" key={v.id}>
                    <strong>
                      {v.date} · {v.title || 'Untitled day'}
                    </strong>
                    <pre>{v.body}</pre>
                    {!!v.tags?.length && <p>Tags: {v.tags.map(tag=>`#${tag}`).join(', ')}</p>}
                    <button
                      className="sync-secondary"
                      disabled={busy}
                      onClick={() => void resolve(v)}
                    >
                      Keep this version
                    </button>
                  </div>
                ))}
              </>
            )}
          </>
        )}
        {error && (
          <p className="sync-error" role="alert">
            {error}
          </p>
        )}
        {info && <p role="status">{info}</p>}
        {automaticError && (
          <details>
            <summary>Connection details</summary>
            <p>{automaticError}</p>
          </details>
        )}
      </dialog>
    </>
  );
}
