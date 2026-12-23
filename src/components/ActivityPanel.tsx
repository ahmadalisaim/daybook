import { useMemo, useRef, useState } from 'react';
import { CalendarRange, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { localDate, Note } from '../domain/notes';
import { yearActivity } from '../domain/activity';
export default function ActivityPanel({
  notes,
  currentDate,
  onSelect,
}: {
  notes: Note[];
  currentDate: string;
  onSelect: (date: string) => Promise<boolean>;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    grid = useRef<HTMLDivElement>(null);
  const [year, setYear] = useState(Number(currentDate.slice(0, 4))),
    [focus, setFocus] = useState(currentDate);
  const [pending, setPending] = useState(false),
    [error, setError] = useState('');
  const activity = useMemo(() => yearActivity(notes, year), [notes, year]);
  const changeYear = (next: number) => {
    setYear(next);
    setFocus(`${next}-01-01`);
  };
  const close = () => dialog.current?.close();
  const pick = async (date: string) => {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      if (await onSelect(date)) close();
      else setError('Save your current note before opening another day.');
    } catch {
      setError('Could not open this day. Your current note is still here.');
    } finally {
      setPending(false);
    }
  };
  return (
    <>
      <button
        className="activity-button"
        onClick={() => {
          changeYear(Number(currentDate.slice(0, 4)));
          setFocus(currentDate);
          setError('');
          dialog.current?.showModal();
        }}
      >
        <CalendarRange size={16} />
        <span>Writing activity</span>
      </button>
      <dialog
        ref={dialog}
        className="activity-dialog"
        aria-labelledby="activity-heading"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            const box = event.currentTarget.getBoundingClientRect();
            if (
              event.clientX < box.left ||
              event.clientX > box.right ||
              event.clientY < box.top ||
              event.clientY > box.bottom
            )
              close();
          }
        }}
      >
        <header className="activity-header">
          <div>
            <h2 id="activity-heading">Your year in words.</h2>
            <p>A little space, one day at a time.</p>
          </div>
          <button aria-label="Close activity" onClick={close}>
            <X size={20} />
          </button>
        </header>
        <div className="activity-year">
          <button
            aria-label="Previous activity year"
            disabled={pending || year <= 1000}
            onClick={() => changeYear(year - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <strong>{year}</strong>
          <button
            aria-label="Next activity year"
            disabled={pending || year >= 9999}
            onClick={() => changeYear(year + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="activity-stats">
          <div>
            <strong>{activity.count}</strong>
            <span>Days with notes</span>
          </div>
          <div>
            <strong>{activity.words.toLocaleString()}</strong>
            <span>Words written</span>
          </div>
          <div>
            <strong>
              {activity.longest}
              <small> days</small>
            </strong>
            <span>Longest streak</span>
          </div>
        </div>
        <p className="activity-hint">
          Select a day to open its note. Scroll across the calendar on smaller screens.
        </p>
        <div className="activity-scroll">
          <div className="activity-months" aria-hidden="true">
            {Array.from({ length: 12 }, (_, month) => (
              <span
                key={month}
                style={{
                  gridColumn:
                    Math.floor(
                      (activity.offset +
                        activity.days.findIndex(
                          (day) => day.date === localDate(new Date(year, month, 1, 12)),
                        )) /
                        7,
                    ) + 1,
                }}
              >
                {new Date(year, month, 1).toLocaleDateString(undefined, { month: 'short' })}
              </span>
            ))}
          </div>
          <div className="activity-calendar-row">
            <div className="activity-weekdays" aria-hidden="true">
              {['Mon', '', 'Wed', '', 'Fri', '', ''].map((day, index) => (
                <span key={index}>{day}</span>
              ))}
            </div>
            <div
              ref={grid}
              className="activity-grid"
              role="group"
              aria-label={`Journal activity for ${year}`}
            >
              {Array.from({ length: activity.offset }, (_, i) => (
                <span key={`blank-${i}`} />
              ))}
              {activity.days.map((day) => (
                <button
                  key={day.date}
                  data-activity-date={day.date}
                  data-level={day.level}
                  className={day.date === currentDate ? 'activity-current' : ''}
                  disabled={pending}
                  tabIndex={day.date === focus ? 0 : -1}
                  onFocus={() => setFocus(day.date)}
                  aria-label={`${new Date(day.date + 'T12:00:00').toLocaleDateString(undefined, { dateStyle: 'full' })}, ${day.active ? `${day.words} words` : 'no note'}`}
                  title={`${day.date} · ${day.active ? `${day.words} words` : 'No note'}`}
                  onClick={() => void pick(day.date)}
                  onKeyDown={(event) => {
                    const move: Record<string, number> = {
                      ArrowLeft: -7,
                      ArrowRight: 7,
                      ArrowUp: -1,
                      ArrowDown: 1,
                    };
                    let index = activity.days.findIndex((value) => value.date === day.date);
                    if (event.key === 'Home') index = 0;
                    else if (event.key === 'End') index = activity.days.length - 1;
                    else if (event.key in move)
                      index = Math.max(
                        0,
                        Math.min(activity.days.length - 1, index + move[event.key]),
                      );
                    else return;
                    event.preventDefault();
                    const next = activity.days[index].date;
                    setFocus(next);
                    grid.current
                      ?.querySelector<HTMLButtonElement>(`[data-activity-date="${next}"]`)
                      ?.focus();
                  }}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="activity-legend">
          <span>Less</span>
          {[0, 1, 2, 3, 4].map((level) => (
            <i key={level} data-level={level} />
          ))}
          <span>More words</span>
        </div>
        {error && (
          <p className="tag-error" role="alert">
            {error}
          </p>
        )}
      </dialog>
    </>
  );
}
