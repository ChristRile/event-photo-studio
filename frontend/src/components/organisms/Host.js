import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import StudioLayout from '../templates/StudioLayout';
import { Action, Field, Brand } from '../atoms/StudioUI';
import PhotoStrip from '../molecules/PhotoStrip';
import BookingCalendar, { labels, day } from '../molecules/BookingCalendar';
import useEventEnd from '../../hooks/useEventEnd';
import Album from './Album';
import { api, photo, root } from '../../services/studio';
const date = (e) =>
  new Date(e.date + 'T00:00').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
const time = (e) =>
  [e.start, e.end]
    .map((x) =>
      new Date('2000-01-01T' + x).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
    )
    .join(' – ');
const currentEvent = (events) => events.find((e) => ['pending', 'confirmed', 'live'].includes(e.status));
function Dashboard({ events, role }) {
  const current = currentEvent(events);
  return (
    <>
      <div className="row">
        <div>
          <small>YOUR WORKSPACE</small>
          <h1>My events</h1>
          <p>Manage your events and albums.</p>
        </div>
        <div className="row">
          {role === 'admin' && (
            <Action tone="soft" to="/management">
              Management
            </Action>
          )}
          {current ? (
            <Action to={'/host/' + current.id}>View current event</Action>
          ) : (
            <Action to="/new">+ Request event</Action>
          )}
        </div>
      </div>
      <div className="panel">
        {current
          ? 'One event at a time. You can request another after this event ends or if the request is declined or cancelled.'
          : 'Bookings are free. Donations are welcome and entirely optional.'}
      </div>
      {events.map((e) => {
        const path = '/host/' + e.id;
        return (
          <article key={e.id}>
            <section className="panel">
              <div className="row">
                <h2>
                  <Link to={path}>{e.title}</Link>
                </h2>
                <b className="pill">{e.closed && e.approved ? 'Closed' : labels[e.status]}</b>
              </div>
              <p>
                {date(e)} • {time(e)}
              </p>
              {e.status === 'completed' ? (
                <p>
                  Event ended. Originals and drafts expire at closing. Published PDF links last seven
                  days from publication.
                </p>
              ) : e.approved ? (
                <>
                  <div className="stats">
                    <Link to={path + '/gallery'}>
                      Photos<strong>{e.count}</strong>
                    </Link>
                    <div>
                      Guests<strong>{e.guests}</strong>
                    </div>
                    <div>
                      Album<strong>{e.published ? 'Published' : 'Draft'}</strong>
                    </div>
                  </div>
                  <div className="row">
                    <Action tone="soft" to={path}>
                      View QR
                    </Action>
                    <Action tone="soft" to={path + '/review'}>
                      Review photos
                    </Action>
                    <Action to={path + (e.count ? '/album' : '/gallery')}>Build album</Action>
                  </div>
                </>
              ) : (
                <Action tone="soft" to={path}>
                  View request
                </Action>
              )}
            </section>
            {e.status !== 'completed' && (
              <section className="panel row">
                <div>
                  <h3>Event settings</h3>
                  <p>
                    {e.limit} per guest, {e.event_limit} per event, 1 MB per stored photo • 7-day album
                    availability
                  </p>
                </div>
                {(e.approved || e.status === 'pending') && (
                  <Action tone="soft" to={path + '/edit'}>
                    Edit settings
                  </Action>
                )}
              </section>
            )}
          </article>
        );
      })}
    </>
  );
}
function Settings({ event = {}, submit, busy }) {
  const [selected, select] = useState(event.date || day(Date.now()));
  const locked = !!event.approved;
  return (
    <div className="manage request">
      <aside className="panel">
        <h3>Check availability</h3>
        <BookingCalendar value={selected} onChange={locked ? () => {} : select} />
      </aside>
      <form className="panel" onSubmit={submit}>
        <h1>{event.id ? 'Event settings' : 'Request an event'}</h1>
        <Field
          label="Event name"
          name="title"
          readOnly={locked}
          defaultValue={event.title}
          maxLength={100}
        />
        <Field label="Location" name="location" defaultValue={event.location} />
        <Field
          label="Date"
          type="date"
          name="date"
          readOnly={locked}
          value={selected}
          onChange={(e) => select(e.target.value)}
        />
        <div className="row">
          {['start', 'end'].map((k) => (
            <Field
              key={k}
              label={k === 'start' ? 'Start (Manila)' : 'End (Manila)'}
              type="time"
              name={k}
              readOnly={locked}
              defaultValue={event[k]?.slice(0, 5)}
            />
          ))}
        </div>
        <Field
          label="Photos per guest"
          name="limit"
          type="number"
          min="1"
          max="5"
          defaultValue={Math.min(event.limit || 5, 5)}
        />
        <p>
          Up to 100 photos per event, compressed to 1 MB each or less. Finish your album before the
          scheduled end. Originals and drafts expire then. Published PDFs last seven days.
        </p>
        {locked ? (
          <label>
            <input type="checkbox" name="closed" defaultChecked={event.closed} /> Close uploads
          </label>
        ) : (
          <p>Approval unlocks guest invitations. Booking is free and donations are optional.</p>
        )}
        <Action disabled={busy}>{event.id ? 'Save changes' : 'Submit request'}</Action>
      </form>
    </div>
  );
}
function Details({ event: e, path, url }) {
  const [copy, set] = useState('Copy guest link');
  const link = (process.env.REACT_APP_PUBLIC_URL || window.location.origin) + '/e/' + e.id;
  return (
    <section className="details">
      <h1>Event information</h1>
      <p>Manage your event and invite guests. Donations are welcome and entirely optional.</p>
      <div className="split">
        <div className="panel stack">
          <h2>{e.title}</h2>
          <small>{e.ended ? 'CLOSED' : labels[e.status]}</small>
          <p>Date</p>
          <strong>{date(e)}</strong>
          <p>Time</p>
          <strong>{time(e)}</strong>
          <p>Location</p>
          <strong>{e.location}</strong>
          <Link to={path + '/edit'}>Edit settings</Link>
          <Action tone="soft" to={path + '/gallery'}>
            View gallery
          </Action>
        </div>
        <div className="panel stack">
          <h2>Invite your guests</h2>
          <p>Scan to open the guest album.</p>
          <img className="qr" src={url + '/qr'} alt="Guest QR code" />
          <a className="center" href={link}>
            Preview guest page
          </a>
          <Action href={url + '/qr'} download="afterglow.png">
            Download QR code
          </Action>
          <Action
            tone="soft"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                set('Link copied');
              } catch {
                set(link);
              }
            }}
          >
            {copy}
          </Action>
        </div>
      </div>
    </section>
  );
}
export default function Host({ view }) {
  const { id, step } = useParams(),
    navigate = useNavigate();
  const [data, set] = useState(),
    [error, fail] = useState(''),
    [index, pick] = useState(0);
  const [busy, wait] = useState(false);
  const endpoint = id ? 'events/' + id : 'events',
    path = '/host/' + id,
    url = root + endpoint;
  useEffect(() => {
    let active = true;
    fail('');
    set(undefined);
    pick(0);
    api(endpoint)
      .then((d) => active && set(d))
      .catch((e) => active && fail(e.message));
    return () => {
      active = false;
    };
  }, [endpoint, view, step]);
  async function submit(e) {
    e.preventDefault();
    wait(true);
    fail('');
    try {
      const saved = await api(endpoint, Object.fromEntries(new FormData(e.target)));
      navigate('/host/' + saved.id);
    } catch (err) {
      fail(err.message);
    } finally {
      wait(false);
    }
  }
  const ended = useEventEnd(data);
  if (ended)
    return (
      <StudioLayout section="Event history">
        <section className="panel stack">
          <h1>{data.title}</h1>
          <h3>Event ended</h3>
          <p>
            Original photos and drafts are no longer available. Published PDF links last seven days from
            publication.
          </p>
          <Link to="/dashboard">Back to my events</Link>
        </section>
      </StudioLayout>
    );
  const notice = data?.approved && (
    <p role="note">
      Download photos or publish your album before {data.date} at {data.end.slice(0, 5)} Manila time.
      Originals and drafts expire then. Published PDFs last seven days.
    </p>
  );
  if (step === 'gallery' && data?.approved)
    return (
      <StudioLayout>
        <div className="workspace">
          <aside>
            <Brand />
            <small>WORKSPACE</small>
            <b>Gallery</b>
            <Link to={path}>Event details</Link>
            <Link to={path + '/edit'}>Settings</Link>
            <Link to="/dashboard">Host account</Link>
          </aside>
          <section>
            <div className="row">
              <div>
                <h1>{data.title}</h1>
                <p>Event gallery / {data.photos.length} photos</p>
              </div>
              <Action href={url + '/zip'} download="photos.zip">
                Download all
              </Action>
            </div>
            {notice}
            <PhotoStrip
              host
              images={data.photos.map((p) => photo(p.id))}
              index={index}
              setIndex={pick}
            />
            <Action to={path + '/review'}>Review photos</Action>
          </section>
        </div>
      </StudioLayout>
    );
  return (
    <StudioLayout section={{ review: 'Review', album: 'Album', publish: 'Publish' }[step] || 'Overview'}>
      {notice}
      {error && <p role="alert">{error}</p>}
      {view === 'new' && data?.events ? (
        currentEvent(data.events) ? (
          <section className="panel stack">
            <h1>You already have an event</h1>
            <p>You can request another after your current event ends.</p>
            <Action to="/dashboard">My events</Action>
          </section>
        ) : (
          <Settings busy={busy} submit={submit} />
        )
      ) : !data ? (
        !error && 'Loading…'
      ) : data.events ? (
        <Dashboard events={data.events} role={data.role} />
      ) : step === 'edit' && (data.approved || data.status === 'pending') ? (
        <Settings busy={busy} event={data} submit={submit} />
      ) : !data.approved ? (
        <section className="panel stack">
          <small>EVENT REQUEST</small>
          <h1>{data.title}</h1>
          <h3>{labels[data.status]}</h3>
          <p>
            {date(data)} / {time(data)} / {data.location}
          </p>
          {data.status === 'pending' ? (
            <>
              <p>Your request is waiting for review. This time is still available to other hosts.</p>
              <Action to={path + '/edit'}>Edit request</Action>
            </>
          ) : (
            <Action to="/new">Request another time</Action>
          )}
          <Link to="/dashboard">Back to my events</Link>
        </section>
      ) : ['review', 'album', 'publish'].includes(step) ? (
        <Album key={step} event={data} step={step} path={path} />
      ) : (
        <Details event={data} path={path} url={url} />
      )}
    </StudioLayout>
  );
}
