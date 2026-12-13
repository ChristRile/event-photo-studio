import { useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Action, Art, Field } from '../atoms/StudioUI';
import { api, root, photo } from '../../services/studio';
const page = (ids = [], size = 2, theme = 'Classic') => ({ ids, size, theme });
function fill(ids, size = 2, theme) {
  return Array.from({ length: Math.ceil(ids.length / size) }, (_, i) =>
    page(ids.slice(i * size, i * size + size), size, theme),
  );
}
function Cover({ event }) {
  return (
    <div className="cover">
      <h2>{event.title}</h2>
      <Art />
      <small>{event.date}</small>
    </div>
  );
}
function Publish({ event, path }) {
  const emails = [...new Set(event.guests.map((g) => g.email).filter(Boolean))];
  const [list, set] = useState(emails),
    [chosen, choose] = useState(emails),
    [status, report] = useState(''),
    [busy, wait] = useState(false);
  const url = 'events/' + event.id;
  async function send() {
    wait(true);
    try {
      const { failed, local } = await api(url + '/send', { email: chosen });
      choose(failed);
      report(
        failed.length
          ? 'Delivery failed. Retry the selected addresses.'
          : local
            ? 'Album published. Emails printed to the Django console.'
            : 'Album sent.',
      );
    } catch (e) {
      report(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <small>STEP 3 OF 3</small>
      <h1>Ready to share?</h1>
      <p>Review the PDF and choose who should receive it.</p>
      <div className="split publish">
        <section className="panel stack">
          <h3>Album preview</h3>
          <Cover event={event} />
          <p>{event.pages.length + 1} pages</p>
          <Action tone="soft" href={root + url + '/pdf'} download="album.pdf">
            Download PDF
          </Action>
          <a href={root + url + '/pdf'} target="_blank" rel="noreferrer">
            Open full PDF preview
          </a>
          <Link to={path + '/album'}>Edit album</Link>
        </section>
        <section className="panel stack">
          <h3>Recipients</h3>
          <p>Send a private download link (recommended).</p>
          <label>
            <input
              type="checkbox"
              checked={!!list.length && chosen.length === list.length}
              onChange={(e) => choose(e.target.checked ? list : [])}
            />{' '}
            Select all recipients ({list.length})
          </label>
          {list.map((email) => (
            <label key={email}>
              <input
                type="checkbox"
                checked={chosen.includes(email)}
                onChange={(e) =>
                  choose(e.target.checked ? [...chosen, email] : chosen.filter((x) => x !== email))
                }
              />{' '}
              {event.guests.find((g) => g.email === email)?.name} {email}
            </label>
          ))}
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              const email = e.target.address.value.toLowerCase();
              set([...new Set([...list, email])]);
              choose([...new Set([...chosen, email])]);
              e.target.reset();
            }}
          >
            <Field
              label="Add another recipient"
              type="email"
              name="address"
              placeholder="email@example.com"
            />
            <Action tone="soft">Add</Action>
          </form>
          <p>Published PDF expires in 7 days • {chosen.length} recipients selected</p>
          <Action disabled={busy || !chosen.length} onClick={send}>
            Publish & send album
          </Action>
          <p role="status">{status}</p>
          <p>Emails are sent individually to keep addresses private.</p>
        </section>
      </div>
    </>
  );
}
export default function Album({ event, step, path }) {
  const navigate = useNavigate(),
    queue = useRef(Promise.resolve());
  const [pages, set] = useState(event.pages),
    [index, pick] = useState(0),
    [all, apply] = useState(false);
  const [status, report] = useState(''),
    [filter, show] = useState('All photos'),
    [guest, who] = useState(''),
    [reverse, sort] = useState(false);
  const [ids, select] = useState([...new Set(event.pages.flatMap((p) => p.ids))]);
  const current = pages[index];
  function save(next, go) {
    set(next);
    report('Saving…');
    const task = queue.current.then(() =>
      api('events/' + event.id + '/draft', { pages: JSON.stringify(next) }),
    );
    queue.current = task.catch(() => {});
    task
      .then(() => {
        report('Draft saved');
        if (go) navigate(path + go);
      })
      .catch((e) => report(e.message));
  }
  if (step === 'publish' && pages.length) return <Publish event={event} path={path} />;
  if (step === 'review' || !pages.length) {
    const visible = event.photos.filter(
      (p) =>
        (!guest || String(p.roll_id) === guest) &&
        (filter === 'All photos' || ids.includes(p.id) === (filter === 'Selected')),
    );
    if (reverse) visible.reverse();
    function proceed() {
      const kept = pages
        .map((p) => ({ ...p, ids: p.ids.filter((id) => ids.includes(id)) }))
        .filter((p) => p.ids.length);
      const placed = kept.flatMap((p) => p.ids);
      save([...kept, ...fill(ids.filter((id) => !placed.includes(id)))], '/album');
    }
    return (
      <>
        <div className="row">
          <div>
            <small>STEP 1 OF 3</small>
            <h1>Choose your memories</h1>
            <p>Select photos for the album. Original uploads stay unchanged.</p>
          </div>
          <Action disabled={!ids.length} onClick={proceed}>
            Continue to album
          </Action>
        </div>
        <div className="row filters">
          {['All photos', 'Selected', 'Excluded'].map((x) => (
            <button key={x} aria-pressed={x === filter} onClick={() => show(x)}>
              {x} {x === 'Selected' ? ids.length : x === 'All photos' ? event.photos.length : ''}
            </button>
          ))}
          <select className="push" aria-label="Guest" onChange={(e) => who(e.target.value)}>
            <option value="">All guests</option>
            {event.guests.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <select aria-label="Order" onChange={() => sort(!reverse)}>
            <option>Newest first</option>
            <option>Oldest first</option>
          </select>
        </div>
        {!event.photos.length && <Link to={path}>No photos yet. Invite your guests →</Link>}
        <div className="grid">
          {visible.map((p) => (
            <label key={p.id}>
              <input
                type="checkbox"
                checked={ids.includes(p.id)}
                onChange={(e) =>
                  select(e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id))
                }
              />
              <img alt="" src={photo(p.id)} />
              Photo {p.id}
            </label>
          ))}
        </div>
        <div className="row">
          <p>
            {ids.length} selected • Excluding does not delete a photo. {status}
          </p>
          <Action
            tone="soft"
            onClick={() => select([...new Set([...ids, ...visible.map((p) => p.id)])])}
          >
            Select all
          </Action>
        </div>
      </>
    );
  }
  function place(id) {
    if (!current || !ids.includes(id)) return;
    const next = pages.map((p) => ({ ...p, ids: p.ids.filter((x) => x !== id) }));
    const target = next[index];
    if (target.ids.length === target.size) {
      const swapped = target.ids.pop();
      const old = pages.findIndex((p) => p.ids.includes(id));
      next[old].ids.push(swapped);
    }
    target.ids.push(id);
    save(next);
  }
  function layout(changes) {
    const next = pages.flatMap((p, i) => {
      if (i !== index && !all) return [p];
      const updated = { ...p, ...changes };
      return p.ids.length ? fill(p.ids, updated.size, updated.theme) : [updated];
    });
    save(next);
  }
  return (
    <>
      <div className="row">
        <div>
          <small>STEP 2 OF 3</small>
          <h1>Build your album</h1>
        </div>
        <span role="status">{status}</span>
        <Action
          onClick={() =>
            save(
              pages.filter((p) => p.ids.length),
              '/publish',
            )
          }
        >
          Preview PDF
        </Action>
      </div>
      <div className="builder">
        <section className="panel stack">
          <h3>Selected photos</h3>
          <Link to={path + '/review'}>{ids.length} photos • Edit selection</Link>
          <div className="thumbs">
            {[...ids]
              .sort((a, b) => (reverse ? b - a : a - b))
              .map((id) => (
                <button
                  key={id}
                  onClick={() => place(id)}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', String(id))}
                >
                  <img draggable={false} alt={'Place ' + id} src={photo(id)} />
                </button>
              ))}
          </div>
          <button onClick={() => sort(!reverse)}>Sort by upload time {reverse ? '↓' : '↑'}</button>
          <Action
            tone="soft"
            onClick={() => {
              pick(0);
              save(
                fill(
                  [...ids].sort((a, b) => (reverse ? b - a : a - b)),
                  current?.size,
                  current?.theme,
                ),
              );
            }}
          >
            Auto-fill pages
          </Action>
        </section>
        <section className="canvas">
          <b>
            Page {index + 2} / {pages.length + 1}
          </b>
          {current ? (
            <div
              className={'paper ' + current.theme}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => place(Number(e.dataTransfer.getData('text/plain')))}
            >
              <small>{current.theme !== 'Minimal' && 'THE LITTLE MOMENTS'}</small>
              <div className={'slots n' + current.size}>
                {Array.from({ length: current.size }, (_, i) =>
                  current.ids[i] ? (
                    <img key={i} alt="" src={photo(current.ids[i])} />
                  ) : (
                    <span key={i}>Drop a photo</span>
                  ),
                )}
              </div>
              {index + 2}
            </div>
          ) : (
            <Cover event={event} />
          )}
          <div className="row center">
            <button onClick={() => pick(-1)}>Cover</button>
            {pages.map((p, i) => (
              <button key={i} aria-pressed={i === index} onClick={() => pick(i)}>
                Page {i + 2}
              </button>
            ))}
            <button
              onClick={() => {
                pick(pages.length);
                save([...pages, page()]);
              }}
            >
              + Add page
            </button>
          </div>
        </section>
        <section className="panel stack">
          <h3>Page layout</h3>
          {current && (
            <>
              Photos per page
              <div className="layouts">
                {[1, 2, 3, 4].map((size) => (
                  <button
                    key={size}
                    aria-pressed={current.size === size}
                    onClick={() => layout({ size })}
                  >
                    <div className={'slots n' + size}>
                      {Array.from({ length: size }, (_, i) => (
                        <span key={i} />
                      ))}
                    </div>
                    {size} photo{size > 1 ? 's' : ''}
                  </button>
                ))}
              </div>
              Theme
              {['Classic', 'Pastel', 'Minimal'].map((theme) => (
                <button
                  key={theme}
                  aria-pressed={current.theme === theme}
                  onClick={() => layout({ theme })}
                >
                  {theme}
                </button>
              ))}
              Apply to
              <select value={all ? 'all' : 'one'} onChange={(e) => apply(e.target.value === 'all')}>
                <option value="one">Current page</option>
                <option value="all">All pages</option>
              </select>
              <p>Click or drag a photo to place it. Empty pages are omitted from preview.</p>
            </>
          )}
        </section>
      </div>
    </>
  );
}
