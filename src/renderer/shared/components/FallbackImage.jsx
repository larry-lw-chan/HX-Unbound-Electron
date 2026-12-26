import { useEffect, useState } from 'react';

// An <img> that tries its fallback URLs in order and hides itself when none loads. Resetting on
// a new URL list keeps a browsing list from showing the previous block's picture.
export default function FallbackImage({urls = [], small = false, alt = '', ...props}) {
  const key = (urls || []).join('|');
  const list = small ? [...(urls || [])].reverse() : (urls || []);
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [key]);
  const src = list[index];
  return (
    <img {...props} alt={alt} src={src || undefined}
      style={{...(index >= list.length && !src ? {visibility: 'hidden'} : {}), ...(props.style || {})}}
      onError={() => setIndex(value => value + 1)} />
  );
}
