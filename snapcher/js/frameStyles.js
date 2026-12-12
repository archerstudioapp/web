/**
* frameStyles.js
* ------------------------------------------------
* Card shape: 2in x 6in (1:3) — the industry-standard physical photobooth
* strip size, with a dedicated TITLE band up top and a LOGO/caption band
* at the bottom, so branding never crowds the photos.
*
* Each frame can have two customizable image layers:
* Main Background — optional public/frames/<id>/background.svg
* Overlay         — optional public/frames/<id>/overlay.svg (transparent over
* the photo area; only border/decoration/title/logo ink)
*
* ...plus, new: each of the 1–6 photo SLOTS carries its own style —
* { x, y, w, h,         fractions (0..1) of the REF_W x REF_H canvas
* rotate,               degrees, -30..30, applied only to the final composite
* border,               true/false
* borderColor,          default '#ffffff'
* borderWidth,          fraction of REF_W
* radius }              true/false — rounded corners
*
* ...and now: each FRAME can also carry a `filter` — a CSS `filter`
* string (grayscale, sepia, contrast, etc.) applied only to the photo
* pixels inside each slot (background/overlay art is never filtered).
* Reuse one of the FILTERS presets below, combine your own, or omit it
* for 'none'. See FILTERS for ready-made looks (classicBlack, sepia, ...).
*
* To make your own frame: duplicate a folder under public/frames/, drop in
* your own background/overlay art (any image format, same 1:3 aspect,
* e.g. 600x1800 or 1200x3600), add a FRAMES entry, and set `slots` —
* use slotsWith(styles, count) to generate a 1–6 slot layout with shared
* geometry and per-slot border/rotation overrides.
*/
(function (global) {
  const REF_W = 600;
  const REF_H = 1800; // 600 x 1800 = 1:3 = 2in x 6in
  // Shared geometry: Pushed up to the top, thicker side margins,
  // leaving the bottom ~18% completely open for branding.
  function slotLayout(count) {
    const startY = 0.04;
    const totalSpan = 0.78;
    const gapY = 0.02;
    const height = (totalSpan - gapY * (count - 1)) / count;
    return Array.from({ length: count }, (_, i) => ({
      x: 0.10,
      y: startY + i * (height + gapY),
      w: 0.80,
      h: height
    }));
  }
  /** Merge a 1–6 slot layout with per-slot style overrides. */
  function slotsWith(styles, count = 4) {
    if (!Number.isInteger(count) || count < 1 || count > 6) {
      throw new RangeError('A frame must have between 1 and 6 photo slots.');
    }
    return slotLayout(count).map((rect, i) => ({ ...rect, ...(styles[i] || styles[0] || {}) }));
  }
  // ---- Reusable photo-filter presets ----------------------------------
  // Plain CSS `filter` strings (https://developer.mozilla.org/docs/Web/CSS/filter).
  // Assigned to a frame's `filter` field; applied only to the photo layer
  // inside each slot via ctx.filter right before it's drawn (see drawSlot).
  // Mix your own any time — e.g. 'grayscale(1) contrast(1.2) brightness(0.9)'.
  const FILTERS = {
    none: 'none',
    classicBlack: 'grayscale(1) contrast(1.35) brightness(0.92)',
    blackAndWhite: 'grayscale(1) contrast(1.05) brightness(1.02)',
    sepia: 'sepia(0.75) saturate(1.15) contrast(1.05) brightness(1.02)',
    nostalgic: 'sepia(0.35) saturate(1.25) contrast(1.08) brightness(1.05) hue-rotate(-8deg)',
    vintageFilm: 'contrast(1.1) saturate(0.85) brightness(0.95) sepia(0.15) hue-rotate(-6deg)',
    noir: 'grayscale(1) contrast(1.5) brightness(0.85)',
    fadedPastel: 'saturate(0.65) brightness(1.08) contrast(0.92)',
    goldenHour: 'sepia(0.25) saturate(1.4) brightness(1.05) hue-rotate(-10deg)',
    coolBlue: 'saturate(1.1) brightness(1.02) hue-rotate(8deg) contrast(1.05)'
  };
  const FRAMES = [
    {
      id: 'pink',
      name: 'Classic Pink',
      description: 'Simpler the better',
      background: 'frames/PINK/background.svg',
      overlay: 'frames/BTS/overlay.svg',
      captionColor: '#000000',
      slots: slotsWith([
        { rotate: 0, border: true, radius: false, borderColor: '#000000', borderWidth: 0.0117 }
      ])
    },
    {
      id: 'blue',
      name: 'Classic Blue',
      description: 'Simpler the better',
      background: 'frames/BLUE/background.svg',
      overlay: 'frames/BTS/overlay.svg',
      captionColor: '#000000',
      slots: slotsWith([
        { rotate: 0, border: true, radius: false, borderColor: '#000000', borderWidth: 0.0117 }
      ])
    },
    {
      id: 'classic-black',
      name: 'FILM',
      description: 'ArcherStudio Film Classics',
      background: 'frames/CLASSIC_BLACK/background.svg',
      overlay: 'frames/CLASSIC_BLACK/overlay.svg',
      captionColor: '#f2e9d2',
      filter: FILTERS.classicBlack,
      slots: slotsWith([
        { rotate: 0, border: true, radius: false, borderColor: '#1e1e1e', borderWidth: 0.01 }
      ], 3)
    },
    {
      id: 'black-white',
      name: 'Brat',
      description: 'Party people spottedz...',
      background: 'frames/BLACK_WHITE/background.svg',
      overlay: 'frames/BTS/overlay.svg',
      captionColor: '#111111',
      slots: slotsWith([
        { rotate: 0, border: true, radius: false, borderColor: '#111111', borderWidth: 0.008 }
      ])
    },
    {
      id: 'sepia-tone',
      name: 'Sepia',
      description: 'Warm, old-photograph tone',
      background: 'frames/SEPIA/background.svg',
      overlay: 'frames/SEPIA/overlay.svg',
      captionColor: '#3c2a1a',
      filter: FILTERS.sepia,
      slots: slotsWith([
        { rotate: 0, border: true, radius: false, borderColor: '#111111', borderWidth: 0.008 }
      ])
    },
    {
      id: 'contact',
      name: 'Back to School',
      description: 'Welcome Back All students!',
      background: 'frames/BTS/background.svg',
      overlay: 'frames/BTS/overlay.svg',
      captionColor: '#000000',
      slots: slotsWith([
        { rotate: 0, border: true, radius: true, borderColor: '#fff', borderWidth: 0.0117 }
      ])
    },
    {
      id: 'darkroom',
      name: 'BTLED',
      description: 'URSC BTLED 2026-2027',
      background: 'frames/BTLED/background.svg',
      overlay: 'frames/BTLED/overlay.svg',
      captionColor: '#f7f6f2',
      slots: slotsWith([
        { rotate: 0, border: true, radius: true, borderColor: '#fff', borderWidth: 0.0117 }
      ])
    },
    {
      id: 'typewriter',
      name: 'CUTE',
      description: 'CUTENESS OVERLOAD!',
      background: 'frames/CUTE/background.svg',
      overlay: 'frames/CUTE/overlay.svg',
      captionColor: '#000000',
      slots: slotsWith([
        { rotate: 0, border: true, radius: true, borderColor: '#fff', borderWidth: 0.0117 }
      ])
    },
    {
      id: 'scrapbook',
      name: 'SLAY',
      description: 'Ganda lang...',
      background: 'frames/SLAY/background.svg',
      overlay: 'frames/SLAY/overlay.svg',
      captionColor: '#000000',
      slots: slotsWith([
        { rotate: 0, border: true, radius: false, borderColor: '#fff', borderWidth: 0.0117 }
      ])
    },
    {
      id: 'viewfinder',
      name: 'FRIENDS',
      description: 'Besties Forever!',
      background: 'frames/FRIENDS/background.svg',
      overlay: 'frames/FRIENDS/overlay.svg',
      captionColor: '#000000',
      slots: slotsWith([
        { rotate: -3, border: true, radius: true, borderColor: '#ffc700', borderWidth: 0.0117 },
        { rotate: 2.5, border: true, radius: true, borderColor: '#38b6ff', borderWidth: 0.0117 },
        { rotate: -2.5, border: true, radius: true, borderColor: '#ff66c4', borderWidth: 0.0117 },
        { rotate: 3, border: true, radius: true, borderColor: '#00bf63', borderWidth: 0.0117 }
      ])
    },
    {
      id: 'ledger',
      name: 'GIANTS',
      description: 'ArcherStudio',
      background: 'frames/GIANTS/background.svg',
      overlay: 'frames/GIANTS/overlay.svg',
      captionColor: '#000000',
      slots: slotsWith([
        { rotate: 0, border: true, radius: false, borderColor: '#fff', borderWidth: 0.0117 }
      ])
    }
  ];
  function getFrame(id) {
    return FRAMES.find((f) => f.id === id) || FRAMES[0];
  }
  // ---- Image loading, cached so repeated draws (thumbnails, live preview,
  // final composite) don't re-fetch the same background/overlay file. ----
  const imageCache = new Map();
  const frameAssetBaseUrl = new URL('../', document.currentScript.src);
  function loadImage(src) {
    if (imageCache.has(src)) return imageCache.get(src);
    const promise = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Failed to load ${src}`));
      img.src = new URL(src, frameAssetBaseUrl).toString();
    });
    imageCache.set(src, promise);
    return promise;
  }
  /** A small reusable neutral-gray placeholder, used where a thumbnail needs
  * to preview a slot before a real photo exists. */
  let placeholderImg = null;
  function getPlaceholderImage() {
    if (placeholderImg) return placeholderImg;
    const c = document.createElement('canvas');
    c.width = 40;
    c.height = 40;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, 0, 40, 40);
    placeholderImg = c;
    return placeholderImg;
  }
  function drawStretched(ctx, img, dx, dy, dw, dh) {
    ctx.drawImage(img, dx, dy, dw, dh);
  }
  /** Preserve aspect ratio, centered/letterboxed — used for the live Display
  * overlay, whose box is sized to a single slot's aspect, not the whole card. */
  function drawContained(ctx, img, dx, dy, dw, dh) {
    const scale = Math.min(dw / img.width, dh / img.height);
    const rw = img.width * scale;
    const rh = img.height * scale;
    const rx = dx + (dw - rw) / 2;
    const ry = dy + (dh - rh) / 2;
    ctx.drawImage(img, rx, ry, rw, rh);
  }
  /** object-fit: cover — crop `img` to fill (dx,dy,dw,dh) without distortion. */
  function drawImageCover(ctx, img, dx, dy, dw, dh) {
    const iw = img.width;
    const ih = img.height;
    const scale = Math.max(dw / iw, dh / ih);
    const sw = dw / scale;
    const sh = dh / scale;
    const sx = (iw - sw) / 2;
    const sy = (ih - sh) / 2;
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  }
  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
  async function drawBackground(ctx, frameId, w, h, opts = {}) {
    const frame = getFrame(frameId);
    if (!frame.background) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const img = await loadImage(frame.background);
    (opts.fit === 'contain' ? drawContained : drawStretched)(ctx, img, 0, 0, w, h);
  }
  async function drawOverlay(ctx, frameId, w, h, opts = {}) {
    const frame = getFrame(frameId);
    if (!frame.overlay) return;
    const img = await loadImage(frame.overlay);
    (opts.fit === 'contain' ? drawContained : drawStretched)(ctx, img, 0, 0, w, h);
  }
  function preloadFrame(frameId) {
    const frame = getFrame(frameId);
    return Promise.all(
      [frame.background, frame.overlay].filter(Boolean).map(loadImage)
    );
  }
  /** Pixel rects for all photo slots at canvas size (w, h) — geometry only. */
  function getSlots(frameId, w, h) {
    const frame = getFrame(frameId);
    return frame.slots.map((s) => ({
      x: s.x * w,
      y: s.y * h,
      width: s.w * w,
      height: s.h * h
    }));
  }
  /** A single slot's aspect ratio (width/height) — used to size the live
  * Display stage so the camera preview crops exactly like the final print. */
  function getSlotAspect(frameId, index = 0) {
    const frame = getFrame(frameId);
    const s = frame.slots[index];
    return (s.w * REF_W) / (s.h * REF_H);
  }
  /**
  * Draw one photo into slot `index` of `frameId`, on a canvas sized
  * (canvasW, canvasH) — applying that slot's rotate/border/radius, and
  * the frame's photo `filter` (if any), exactly as authored. Used
  * identically for thumbnails, the final print, and the animated
  * photocard, so styling only ever needs to be defined once.
  *
  * NEW: filterOverride allows dynamic filters (from the radio buttons)
  * to take precedence over the frame's default filter.
  */
  function drawSlot(ctx, frameId, index, img, canvasW, canvasH, filterOverride = 'default') {
    const frame = getFrame(frameId);
    const s = frame.slots[index];
    if (!s) return;
    const w = s.w * canvasW;
    const h = s.h * canvasH;
    const cx = s.x * canvasW + w / 2;
    const cy = s.y * canvasH + h / 2;
    const angle = ((s.rotate || 0) * Math.PI) / 180;
    const cornerRadius = Math.min(w, h) * 0.055;
    const borderWidthPx = (s.borderWidth || 0.008) * canvasW;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.save();
    if (s.radius) roundRectPath(ctx, -w / 2, -h / 2, w, h, cornerRadius);
    else ctx.rect(-w / 2, -h / 2, w, h);
    ctx.clip();
    
    // Evaluate which filter to use (Override > Frame default > None)
    let activeFilter = 'none';
    if (filterOverride && filterOverride !== 'default') {
      activeFilter = FILTERS[filterOverride] || 'none';
    } else {
      activeFilter = frame.filter || 'none';
    }
    
    ctx.filter = activeFilter;
    drawImageCover(ctx, img, -w / 2, -h / 2, w, h);
    ctx.filter = 'none'; // reset
    ctx.restore();
    if (s.border) {
      ctx.lineWidth = borderWidthPx;
      ctx.strokeStyle = s.borderColor || '#ffffff';
      if (s.radius) roundRectPath(ctx, -w / 2, -h / 2, w, h, cornerRadius);
      else ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.stroke();
    }
    ctx.restore();
  }
  global.ArcherFrames = {
    REF_W,
    REF_H,
    FRAMES,
    FILTERS,
    getFrame,
    loadImage,
    preloadFrame,
    drawBackground,
    drawOverlay,
    getSlots,
    getSlotAspect,
    getSlotAspectRatio: getSlotAspect, // alias
    drawImageCover,
    drawSlot,
    getPlaceholderImage
  };
})(window);