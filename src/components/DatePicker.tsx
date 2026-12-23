import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DayPicker } from '@daypicker/react';
import { ChevronDown, X } from 'lucide-react';
import { localDate } from '../domain/notes';
import '@daypicker/react/style.css';

interface Props {
  value: string;
  disabled: boolean;
  noteDates: string[];
  onSelect: (date: string) => Promise<boolean>;
  label?: string;
  buttonText?: string;
}

export default function DatePicker({
  value,
  disabled,
  noteDates,
  onSelect,
  label = 'Go to date',
  buttonText,
}: Props) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false),
    [pending, setPending] = useState(false);
  const [month, setMonth] = useState(() => new Date(value + 'T12:00:00'));
  const [jump, setJump] = useState(value),
    [error, setError] = useState('');
  const selected = useMemo(() => new Date(value + 'T12:00:00'), [value]);
  const marked = useMemo(() => noteDates.map((date) => new Date(date + 'T12:00:00')), [noteDates]);
  const close = () => {
    dialog.current?.close();
    setOpened(false);
    trigger.current?.focus({ preventScroll: true });
  };
  const show = () => {
    setMonth(selected);
    setJump(value);
    setError('');
    setOpened(true);
    dialog.current?.showModal();
  };
  useLayoutEffect(() => {
    if (!opened) return;
    const position = () => {
      if (!trigger.current || !dialog.current) return;
      const anchor = trigger.current.getBoundingClientRect(),
        box = dialog.current.getBoundingClientRect();
      const top =
        anchor.bottom + 10 + box.height <= innerHeight - 12
          ? anchor.bottom + 10
          : anchor.top - box.height - 10;
      dialog.current.style.top = `${Math.max(12, Math.min(top, innerHeight - box.height - 12))}px`;
      dialog.current.style.left = `${Math.max(12, Math.min(anchor.right - box.width, innerWidth - box.width - 12))}px`;
    };
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [opened, error]);
  const choose = async (day: Date) => {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      if (await onSelect(localDate(day))) close();
      else
        setError(
          'Your note could not be saved. Close the calendar and retry saving before changing days.',
        );
    } catch {
      setError('Could not open that day. Your current note is still here.');
    } finally {
      setPending(false);
    }
  };
  return (
    <>
      <button
        ref={trigger}
        className="date-picker-trigger"
        aria-label={label}
        aria-description={selected.toLocaleDateString(undefined, { dateStyle: 'full' })}
        data-date={value}
        aria-haspopup="dialog"
        aria-controls={`${id}-calendar`}
        aria-expanded={opened}
        disabled={disabled}
        onClick={show}
      >
        <span>
          {buttonText ||
            selected.toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
        </span>
        <ChevronDown size={13} />
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          id={`${id}-calendar`}
          className="date-picker-dialog"
          aria-labelledby={`${id}-heading`}
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
          onClose={() => setOpened(false)}
          onClick={(event) => {
            if (event.target !== event.currentTarget) return;
            const box = event.currentTarget.getBoundingClientRect();
            if (
              event.clientX < box.left ||
              event.clientX > box.right ||
              event.clientY < box.top ||
              event.clientY > box.bottom
            )
              close();
          }}
        >
          {opened && (
            <>
              <header className="calendar-header">
                <h2 id={`${id}-heading`}>Choose a day.</h2>
                <button aria-label="Close calendar" onClick={close}>
                  <X size={18} />
                </button>
              </header>
              <DayPicker
                className="daybook-calendar"
                mode="single"
                required
                selected={selected}
                month={month}
                onMonthChange={setMonth}
                onSelect={(day) => {
                  if (day) void choose(day);
                }}
                autoFocus
                fixedWeeks
                showOutsideDays
                weekStartsOn={1}
                disabled={pending}
                modifiers={{ hasNotes: marked }}
                modifiersClassNames={{ hasNotes: 'calendar-has-note' }}
              />
              <div className="calendar-footer">
                <span>
                  <i /> Days with notes
                </span>
                <button
                  className="calendar-today"
                  disabled={pending}
                  onClick={() => void choose(new Date())}
                >
                  Today
                </button>
              </div>
              <form
                className="calendar-jump"
                onSubmit={(event) => {
                  event.preventDefault();
                  const date = new Date(jump + 'T12:00:00');
                  if (
                    !/^\d{4}-\d{2}-\d{2}$/.test(jump) ||
                    !Number.isFinite(date.getTime()) ||
                    localDate(date) !== jump
                  ) {
                    setError('Enter a valid date in YYYY-MM-DD format.');
                    return;
                  }
                  void choose(date);
                }}
              >
                <label htmlFor={`${id}-jump`}>
                  Jump to a date <span>YYYY-MM-DD</span>
                </label>
                <div>
                  <input
                    id={`${id}-jump`}
                    value={jump}
                    onChange={(event) => {
                      setJump(event.target.value);
                      setError('');
                    }}
                    maxLength={10}
                    disabled={pending}
                  />
                  <button disabled={pending} type="submit">
                    Go
                  </button>
                </div>
              </form>
              {error && (
                <p className="calendar-error" role="alert">
                  {error}
                </p>
              )}
            </>
          )}
        </dialog>,
        document.body,
      )}
    </>
  );
}
