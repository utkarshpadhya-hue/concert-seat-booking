import { useEffect, useState } from 'react';
import { MusicIcon } from './icons.jsx';

// Concert artwork with a graceful fallback when the image is missing or fails to load.
// The image is decorative (the title and artist are always shown as text), so alt is empty.
export default function ConcertImage({ src, artistName, className = '', priority = false }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className={`concert-image concert-image--fallback ${className}`} data-testid="image-fallback">
        <MusicIcon size={36} />
        {artistName && <span>{artistName}</span>}
      </div>
    );
  }

  return (
    <img
      className={`concert-image ${className}`}
      src={src}
      alt=""
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
