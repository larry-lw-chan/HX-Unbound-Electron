import { useEffect, useState } from 'react';

// A picture's own pixels give its outline: crop to the transparent border so the gear can stand
// on the scene's floor. One promise per URL; errors resolve to null, like a missing picture.
const cuts = new Map();

export function picture(url) {
  if (!cuts.has(url)) cuts.set(url, new Promise(resolve => {
    const img = new Image();
    // Electron serves these files same-origin under hxapp://app/. Setting crossOrigin makes Chromium
    // ask for a CORS response, which this custom protocol does not give, and the picture fails.
    img.onload = () => {
      const w = img.naturalWidth, h = img.naturalHeight, canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const pen = canvas.getContext('2d', {willReadFrequently: true});
      pen.drawImage(img, 0, 0);
      let box = [0, 0, w, h];
      try {
        const data = pen.getImageData(0, 0, w, h).data;
        let l = w, t = h, r = -1, b = -1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 12) {
          if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y;
        }
        if (r >= l && b >= t) box = [l, t, r - l + 1, b - t + 1];
      } catch (_) { /* a picture the page may not read is shown whole */ }
      const out = document.createElement('canvas');
      out.width = box[2]; out.height = box[3];
      out.getContext('2d').drawImage(canvas, box[0], box[1], box[2], box[3], 0, 0, box[2], box[3]);
      resolve({canvas: out, w: box[2], h: box[3]});
    };
    img.onerror = () => resolve(null);
    img.src = url;
  }));
  return cuts.get(url);
}

export async function firstPicture(urls) {
  for (const url of urls || []) { const found = await picture(url); if (found) return found; }
  return null;
}

export function paint(target, source) {
  if (!target) return;
  target.width = source ? source.w : 1; target.height = source ? source.h : 1;
  if (source) target.getContext('2d').drawImage(source.canvas, 0, 0);
}

// Draw the first picture that loads into each supplied canvas. `urls` is the block's full
// fallback list (given, capture, model); it changes when another block is picked.
export function useGearCutout(urls, targets) {
  const key = (urls || []).join('|');
  const [drawn, setDrawn] = useState(0);
  const [found, setFound] = useState(null);
  useEffect(() => {
    let live = true;
    firstPicture(urls).then(source => {
      if (!live) return;
      for (const target of targets) paint(target && target.current, source);
      setFound(!!source);
      setDrawn(value => value + 1);
    });
    return () => { live = false; };
    // The URL list is the stable key; targets are refs with stable identity.
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return {key, drawn, found};
}
