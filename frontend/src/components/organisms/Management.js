import { useState, useEffect } from 'react';
import ManagementEventFields from '../molecules/ManagementEventFields';
import StudioLayout from '../templates/StudioLayout';
import { Action, Field } from '../atoms/StudioUI';
import BookingCalendar, { labels, day, interval } from '../molecules/BookingCalendar';
import { api } from '../../services/studio';
import '../../management.css';

const actions = {
  edit: 'Edit event',
  approve: 'Approve',
  reject: 'Reject',
  release: 'Release slot',
  confirm: 'Previous confirmation',
  donate: 'Record donation',
};
const pesos = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
function Reservation({ item, refresh }) {
  const [action, choose] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState('');
  const options =
    item.status === 'pending'
      ? ['approve', 'reject']
      : item.status === 'confirmed'
        ? ['donate', 'release']
        : item.approved
          ? ['donate']
          : [];
  if (['pending', 'confirmed', 'live'].includes(item.status)) options.push('edit');
  async function submit(e) {
    e.preventDefault();
    wait(true);
    fail('');
    try {
      const updated = await api('management/' + item.id, {
        action,
        start: item.start,
        end: item.end,
        ...Object.fromEntries(new FormData(e.currentTarget)),
      });
      choose('');
      refresh('Reservation #' + item.id + ' updated.', action === 'edit' ? updated : null);
    } catch (err) {
      fail(err.message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel reservation">
      <div className="row">
        <small>
          #{item.id} · {item.source}
        </small>
        <b className={'pill ' + item.status}>{labels[item.status]}</b>
      </div>
      <h2>{item.title}</h2>
      <p>
        {day(item.start)} · {interval(item.start, item.end)}
        {day(item.end) !== day(item.start) && ' (ends ' + day(item.end) + ')'}
      </p>
      <strong>{item.name}</strong> · <a href={'mailto:' + item.email}>{item.email}</a>
      {item.location && <p>{item.location}</p>}
      {item.limit && (
        <p>
          {item.limit} photos per guest{item.closed ? ' / Uploads closed' : ''}
        </p>
      )}
      {item.guests != null && <p>{item.guests} guests</p>}
      {item.notes && <p>{item.notes}</p>}
      {item.history.map((entry, i) => (
        <p key={i}>
          {actions[entry.action]} · {day(entry.date)} · {entry.actor}{' '}
          {entry.amount !== null && pesos.format(entry.amount)} {entry.note}
        </p>
      ))}
      {!action && options.length > 0 && (
        <div className="row">
          {options.map((key, i) => (
            <Action key={key} tone={i ? 'soft' : 'dark'} onClick={() => choose(key)}>
              {actions[key]}
            </Action>
          ))}
        </div>
      )}
      {action && (
        <form key={action} onSubmit={submit}>
          <h3>
            {actions[action]} · #{item.id}
          </h3>
          {action === 'edit' ? (
            <ManagementEventFields item={item} />
          ) : action === 'approve' ? (
            <p>Approval reserves the time immediately. Donations are optional.</p>
          ) : action === 'donate' ? (
            <>
              <p>Record a voluntary donation already received. This does not affect the booking.</p>
              <Field label="Amount received (PHP)" name="amount" type="number" min="0.01" step=".01" />
              <Field label="Note (optional)" required={false} name="note" maxLength={240} />
            </>
          ) : (
            <Field name="note" label="Reason" maxLength={240} />
          )}
          <div className="row">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                choose('');
                fail('');
              }}
            >
              Cancel
            </button>
            <Action disabled={busy}>{action === 'edit' ? 'Save changes' : actions[action]}</Action>
          </div>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
    </section>
  );
}
export default function Management() {
  const [items, set] = useState(null),
    [date, pick] = useState(''),
    [filter, show] = useState('all'),
    [query, search] = useState(''),
    [version, bump] = useState(0),
    [error, fail] = useState(''),
    [message, report] = useState('');
  function refresh(text, updated) {
    if (updated) {
      if (date) pick(day(updated.start));
      if (filter !== 'all') show(updated.status);
      if (query) search('');
    }
    report(text);
    bump((x) => x + 1);
  }
  useEffect(() => {
    let active = true;
    fail('');
    api('management')
      .then((d) => active && set(d.items))
      .catch((e) => active && fail(e.message));
    return () => {
      active = false;
    };
  }, [version]);
  const rows = items?.filter(
    (x) =>
      (!date || day(x.start) === date) &&
      (filter === 'all' || x.status === filter) &&
      [x.name, x.title, x.email, String(x.id)].join(' ').toLowerCase().includes(query.toLowerCase()),
  );
  const total = items
    ?.flatMap((x) => x.history)
    .filter((d) => d.action === 'donate')
    .reduce((a, d) => a + Number(d.amount), 0);
  return (
    <StudioLayout section="Management">
      <div className="row">
        <div>
          <small>ADMIN WORKSPACE</small>
          <h1>Reservations</h1>
          <p>Approve bookings and track optional donations.</p>
        </div>
        <Action tone="soft" onClick={() => refresh('')}>
          Refresh
        </Action>
      </div>
      {error && <p role="alert">{error}</p>}
      {items && !error ? (
        <>
          <div className="summary">
            {['pending', 'confirmed', 'live'].map((k) => (
              <button
                aria-pressed={filter === k}
                key={k}
                onClick={() => {
                  show(k);
                  pick('');
                }}
              >
                {labels[k]}
                <strong>{items.filter((x) => x.status === k).length}</strong>
              </button>
            ))}
            <div>
              Donations received<strong>{pesos.format(total)}</strong>
            </div>
          </div>
          <div className="manage">
            <aside className="panel">
              <h3>Event calendar</h3>
              <BookingCalendar
                value={date}
                onChange={(d) => pick(d === date ? '' : d)}
                revision={version}
              />
              <button
                onClick={() => {
                  pick('');
                  show('all');
                  search('');
                }}
              >
                Clear filters
              </button>
            </aside>
            <div>
              <div className="row">
                <input
                  type="search"
                  aria-label="Search reservations"
                  placeholder="Search events or clients"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <select aria-label="Status" value={filter} onChange={(e) => show(e.target.value)}>
                  <option value="all">All statuses</option>
                  {Object.entries(labels).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              {message && <p role="status">{message}</p>}
              {!rows.length && <section className="panel">No reservations match this view.</section>}
              {rows.map((x) => (
                <Reservation key={x.id + ':' + x.status + ':' + x.version} item={x} refresh={refresh} />
              ))}
            </div>
          </div>
        </>
      ) : (
        !error && 'Loading…'
      )}
    </StudioLayout>
  );
}
