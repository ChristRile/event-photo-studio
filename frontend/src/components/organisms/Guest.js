import { useEffect, useState, useRef, useMemo } from 'react';
import useEventEnd from '../../hooks/useEventEnd';
import StudioLayout from '../templates/StudioLayout';
import { Brand, Action, Field, Art } from '../atoms/StudioUI';
import PhotoStrip from '../molecules/PhotoStrip';
import { api, photo } from '../../services/studio';

function Camera({ add }) {
  const ref = useRef(),
    [denied, set] = useState(false);
  useEffect(() => {
    let active = true,
      stream;
    async function open() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (active) ref.current.srcObject = stream;
        else stream.getTracks().forEach((t) => t.stop());
      } catch {
        set(true);
      }
    }
    open();
    return () => {
      active = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  function snap() {
    const v = ref.current;
    if (!v.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d').drawImage(v, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (blob) add([new File([blob], 'capture.jpg', { type: 'image/jpeg' })]);
      },
      'image/jpeg',
      0.94,
    );
  }
  return denied ? (
    <p role="alert">Camera unavailable. Enable camera access or choose a file instead.</p>
  ) : (
    <>
      <video autoPlay playsInline muted ref={ref} />
      <button className="shutter" onClick={snap}>
        Capture
      </button>
    </>
  );
}
export default function Guest({ id }) {
  const [event, set] = useState(),
    [step, go] = useState('join'),
    [person, join] = useState(),
    [files, store] = useState([]),
    [index, pick] = useState(0),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [submitted, count] = useState(0),
    [opt, check] = useState(true);
  const endpoint = 'guest/' + id;
  useEffect(() => {
    api(endpoint)
      .then((data) => {
        set(data);
        if (data.photos.length) go('gallery');
      })
      .catch((err) => fail(err.message));
  }, [endpoint]);
  const images = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);
  useEffect(() => () => images.forEach((url) => URL.revokeObjectURL(url)), [images]);
  const upload = (
    <label className="action soft">
      Upload from device
      <input
        className="file"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        onChange={(e) => {
          add(Array.from(e.target.files));
          e.target.value = '';
        }}
      />
    </label>
  );
  const expired = useEventEnd(event);
  useEffect(() => {
    if (expired) {
      store([]);
      join(null);
    }
  }, [expired]);
  const limit = event ? Math.max(0, Math.min(event.limit - event.photos.length, event.remaining)) : 0,
    n = files.length;
  function change(next) {
    pick(0);
    fail('');
    go(next);
  }
  function add(items) {
    const next = [...files, ...items].slice(0, limit);
    store(next);
    if (next.length === limit) change('limit');
    else if (step === 'gallery' && next.length) change('review');
  }
  function remove(i) {
    store(files.filter((_, j) => j !== i));
    pick(0);
    if (n === 1) change('camera');
  }
  async function send() {
    wait(true);
    try {
      const data = await api(endpoint, { ...person, photos: files });
      set(data);
      count(n);
      store([]);
      change('success');
    } catch (e) {
      fail('Upload failed. ' + e.message + ' Your photos are still here.');
    } finally {
      wait(false);
    }
  }
  if (expired)
    return (
      <StudioLayout mobile>
        <Brand />
        <h1>Event ended</h1>
        <p>
          Original photos are no longer available. Published album links expire seven days after
          publication.
        </p>
      </StudioLayout>
    );
  return (
    <StudioLayout mobile>
      <Brand />
      {error && <p role="alert">{error}</p>}
      {event &&
        (step === 'success' ? (
          <>
            <Art />
            <h1>You’re all set.</h1>
            <h3>{submitted} photos submitted</h3>
            <p>The host can include your photos in the album before the event ends.</p>
            <div className="panel">
              <b>Album delivery</b>
              <p>
                {event.opted_in
                  ? 'We’ll email you when it’s ready.'
                  : 'Ask your host for the finished album.'}
              </p>
            </div>
            <Action onClick={() => change('gallery')}>Done</Action>
          </>
        ) : step === 'gallery' ? (
          <>
            <small>YOU’RE AT</small>
            <h1>{event.title}</h1>
            <p>Guest album • No account needed</p>
            <PhotoStrip images={event.photos.map(photo)} index={index} setIndex={pick} />
            {event.ended ? (
              <p>Event closed. Ask the host for your album.</p>
            ) : limit > 0 ? (
              <>
                <Action onClick={() => change('camera')}>Take a photo</Action>
                {upload}
              </>
            ) : (
              <p>You’ve filled your roll!</p>
            )}
            <p>Your uploads are visible to the host.</p>
          </>
        ) : event.status === 'confirmed' && !event.ended ? (
          <>
            <Art />
            <h1>{event.title}</h1>
            <p>
              Uploads open on {event.date} at {event.start.slice(0, 5)} Manila time.
            </p>
            <Action onClick={() => window.location.reload()}>Check again</Action>
          </>
        ) : event.ended ? (
          <>
            <h1>Event closed</h1>
            <p>Contact the host for album availability.</p>
          </>
        ) : !limit ? (
          <>
            <h1>Event full</h1>
            <p>All {event.event_limit} photo slots have been used.</p>
          </>
        ) : step === 'join' ? (
          <>
            <Art />
            <h1>{event.title}</h1>
            <p>
              Up to {limit} photos for you, {event.remaining} of {event.event_limit} slots left. Each
              stored photo is at most 1 MB.
            </p>
            <p>
              Uploads and guest details expire at {event.end.slice(0, 5)} Manila time on {event.date}.
              The host can download photos and share a PDF for seven days. Downloaded copies may remain.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                join(Object.fromEntries(new FormData(e.target)));
                change('camera');
              }}
            >
              <Field name="name" label="Your name" placeholder="Enter your name" maxLength={100} />
              {opt && (
                <Field
                  type="email"
                  name="email"
                  label="Email (for the album)"
                  placeholder="you@example.com"
                />
              )}
              <label>
                <input type="checkbox" checked={opt} onChange={(e) => check(e.target.checked)} /> Email
                me the finished album.
              </label>
              <p>Your email is only used for this event.</p>
              <Action>Open camera</Action>
            </form>
            <p className="center">No account needed</p>
          </>
        ) : step === 'camera' ? (
          <>
            <h2>{event.title}</h2>
            <strong>
              {n} / {limit} photos taken • {limit - n} remaining
            </strong>
            <progress value={n} max={limit} />
            <Camera add={add} />
            {upload}
            <Action disabled={!n} onClick={() => change('review')}>
              Review {n} photos
            </Action>
          </>
        ) : step === 'limit' ? (
          <>
            <Art />
            <h1>You’ve filled your roll!</h1>
            <h3>
              {n} / {limit} photos
            </h3>
            <p>Review your photos and remove any you don’t want to keep.</p>
            <Action onClick={() => change('review')}>Review photos</Action>
          </>
        ) : (
          <>
            <h1>Your photos</h1>
            <p>
              {n} of {limit} captured • {limit - n} remaining
            </p>
            <fieldset disabled={busy}>
              <PhotoStrip images={images} index={index} setIndex={pick} remove={remove} />
              <Action tone="soft" disabled={n === limit} onClick={() => change('camera')}>
                Take more photos
              </Action>
              <Action onClick={send}>
                {busy ? 'Submitting…' : error ? 'Retry upload' : 'Submit ' + n + ' photos'}
              </Action>
            </fieldset>
            <p>Only submitted photos go to the host.</p>
          </>
        ))}
    </StudioLayout>
  );
}
