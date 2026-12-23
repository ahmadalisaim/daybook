import { useEffect, useState } from 'react';
import { BookOpen, Copy, Minus, Square, X } from 'lucide-react';
import { desktop, mobile } from '../services/notes';

export default function TitleBar() {
  const [maximized, setMaximized] = useState(false);
  const [failure, setFailure] = useState('');
  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void import('@tauri-apps/api/window')
      .then(async ({ getCurrentWindow }) => {
        const window = getCurrentWindow();
        const update = async () => {
          const value = await window.isMaximized();
          if (!disposed) setMaximized(value);
        };
        const off = await window.onResized(() => void update().catch(() => {}));
        if (disposed) off();
        else unlisten = off;
        await update();
      })
      .catch(() => setFailure('Window controls could not be initialized.'));
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
  const action = async (command: 'minimize' | 'toggleMaximize' | 'close') => {
    if (!desktop) return;
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow()[command]();
      if (command === 'toggleMaximize') setMaximized(await getCurrentWindow().isMaximized());
      setFailure('');
    } catch {
      setFailure('Unable to change the window. Please try again.');
    }
  };
  if (mobile) return null;
  return (
    <>
      <header className="window-bar" aria-label="Application title bar">
        <div className="window-drag" data-tauri-drag-region>
          <span className="window-brand">
            <BookOpen size={15} />
            <span>
              Daybook<span className="window-dot">.</span>
            </span>
          </span>
          <span className="window-caption">A little space for every day</span>
        </div>
        <div className="window-controls">
          <button
            aria-label="Minimize window"
            title="Minimize"
            disabled={!desktop}
            onClick={() => void action('minimize')}
          >
            <Minus size={15} />
          </button>
          <button
            aria-label={maximized ? 'Restore window' : 'Maximize window'}
            title={maximized ? 'Restore' : 'Maximize'}
            disabled={!desktop}
            onClick={() => void action('toggleMaximize')}
          >
            {maximized ? <Copy size={13} /> : <Square size={12} />}
          </button>
          <button
            className="window-close"
            aria-label="Close window"
            title="Close"
            disabled={!desktop}
            onClick={() => void action('close')}
          >
            <X size={16} />
          </button>
        </div>
      </header>
      {failure && (
        <div className="window-error" role="alert">
          {failure}
        </div>
      )}
    </>
  );
}
