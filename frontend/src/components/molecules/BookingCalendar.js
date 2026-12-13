import { useState, useEffect } from 'react';
import { api } from '../../services/studio';

const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export function day(value) {
  const parts = Object.fromEntries(
    formatter.formatToParts(new Date(value)).map((x) => [x.type, x.value]),
  );
  return [parts.year, parts.month, parts.day].join('-');
}
export const clock = (value) =>
  new Date(value).toLocaleTimeString('en-US', {
    timeZone: 'Asia/Manila',
    hour: 'numeric',
    minute: '2-digit',
  });
export const interval = (start, end) => clock(start) + ' – ' + clock(end);
export const labels = {
  pending: 'Pending approval',
  expired: 'Expired',
  confirmed: 'Confirmed',
  live: 'Live',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Released',
};
export default function BookingCalendar({
  value,
  onChange,
  revision = BookingCalendar.defaultProps.revision,
}) {
  const today = day(Date.now());
  const [month, setMonth] = useState((value || today).slice(0, 7)),
    [slots, setSlots] = useState([]),
    [error, fail] = useState(''),
    [loading, wait] = useState(true);
  useEffect(() => {
    let active = true;
    wait(true);
    fail('');
    setSlots([]);
    api('calendar?month=' + month)
      .then((d) => {
        if (active) setSlots(d.slots);
      })
      .catch((e) => active && fail(e.message))
      .finally(() => active && wait(false));
    return () => {
      active = false;
    };
  }, [month, revision]);
  useEffect(() => {
    if (value) setMonth(value.slice(0, 7));
  }, [value]);
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1),
    days = new Date(y, m, 0).getDate();
  function move(n) {
    const next = new Date(y, m - 1 + n, 1);
    setMonth(next.getFullYear() + '-' + String(next.getMonth() + 1).padStart(2, '0'));
  }
  const busy = (date) =>
    slots.filter(
      (s) => day(s.starts_at) <= date && new Date(s.ends_at) > new Date(date + 'T00:00:00+08:00'),
    );
  return (
    <div className="booking-calendar">
      <div className="row">
        <button type="button" aria-label="Previous month" onClick={() => move(-1)}>
          ‹
        </button>
        <strong>{first.toLocaleString('en-US', { month: 'long', year: 'numeric' })}</strong>
        <button type="button" aria-label="Next month" onClick={() => move(1)}>
          ›
        </button>
      </div>
      <div className="month-grid">
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((x) => (
          <small key={x}>{x}</small>
        ))}
        {Array.from({ length: first.getDay() }, (_, i) => (
          <span key={'pad' + i} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const date = month + '-' + String(i + 1).padStart(2, '0');
          return (
            <button
              type="button"
              key={date}
              aria-label={date}
              aria-pressed={value === date}
              className={busy(date).length ? 'held' : ''}
              onClick={() => onChange(date)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <p>● Reserved times · Manila</p>
      {error ? (
        <p role="alert">{error}</p>
      ) : loading ? (
        'Checking availability…'
      ) : (
        value?.startsWith(month) && (
          <div>
            <b>{value}</b>
            {busy(value).length ? (
              busy(value).map((s) => <p key={s.starts_at}>{interval(s.starts_at, s.ends_at)}</p>)
            ) : (
              <p>No reserved times.</p>
            )}
          </div>
        )
      )}
    </div>
  );
}
BookingCalendar.defaultProps = { revision: 0 };
