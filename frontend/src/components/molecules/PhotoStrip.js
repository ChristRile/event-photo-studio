import { Action } from '../atoms/StudioUI';
export default function PhotoStrip({
  images,
  index,
  setIndex,
  remove,
  host = PhotoStrip.defaultProps.host,
}) {
  if (!images.length) return <p>No photos yet.</p>;
  return (
    <div className={host ? 'gallery' : ''}>
      <div>
        <img className="focus" alt={'Photo ' + (index + 1)} src={images[index]} />
        {remove && (
          <Action tone="soft" onClick={() => remove(index)}>
            Remove this photo
          </Action>
        )}
        <div className="row center">
          <button
            aria-label="Previous"
            onClick={() => setIndex((index + images.length - 1) % images.length)}
          >
            ‹
          </button>
          {index + 1} / {images.length}
          <button aria-label="Next" onClick={() => setIndex((index + 1) % images.length)}>
            ›
          </button>
        </div>
      </div>
      <div>
        {host && <h3>All photos</h3>}
        <div className="thumbs">
          {images.map((src, i) => (
            <div key={src}>
              <button onClick={() => setIndex(i)}>
                <img alt={'View ' + (i + 1)} src={src} />
              </button>
              {remove && (
                <button className="remove" aria-label={'Remove ' + (i + 1)} onClick={() => remove(i)}>
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
        {host && (
          <>
            <p>Newest first</p>
            <Action tone="soft" href={images[index]} download="photo.jpg">
              Download photo
            </Action>
          </>
        )}
      </div>
    </div>
  );
}
PhotoStrip.defaultProps = { host: false };
