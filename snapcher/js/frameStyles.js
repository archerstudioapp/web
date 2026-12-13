/**
* frameStyles.js
* ------------------------------------------------
* Card shapes: 2in x 6in strips, 6in x 2in horizontal strips, and
* 4in x 6in full 4R prints.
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
* Built-in presets are intentionally empty. Create and save frames in the
* Layout Maker; definitions and artwork load through the shared registry.
*/
(function (global) {
  const REF_W = 600;
  const REF_H = 1800;
  const FRAME_FORMATS = {
    strip: { width: 600, height: 1800 },
    'horizontal-strip': { width: 1800, height: 600 },
    '4r': { width: 1200, height: 1800 }
  };
  function getFrameFormat(id) {
    const format = getFrame(id)?.format;
    return Object.prototype.hasOwnProperty.call(FRAME_FORMATS, format) ? format : 'strip';
  }
  function getFrameDimensions(format) {
    return FRAME_FORMATS[Object.prototype.hasOwnProperty.call(FRAME_FORMATS, format) ? format : 'strip'];
  }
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
    coolBlue: 'saturate(1.1) brightness(1.02) hue-rotate(8deg) contrast(1.05)',
    softPortrait: 'brightness(1.08) contrast(0.94) saturate(0.88)',
    vivid: 'saturate(1.35) contrast(1.08) brightness(1.02)',
    matteFilm: 'contrast(0.9) brightness(1.08) saturate(0.82)',
    warmFilm: 'sepia(0.18) saturate(1.12) contrast(1.05) brightness(1.02)'
  };
  const BUILTIN_FRAMES = [
    
  ];
  const FRAMES = [];
  function setFrameRegistry(registry) {
    if (!registry || typeof registry !== 'object' || Array.isArray(registry)
      || !Array.isArray(registry.frames)) {
      throw new TypeError('Frame registry must contain a frames array.');
    }
    const overrides = registry.overrides && typeof registry.overrides === 'object'
      ? registry.overrides
      : {};
    const hiddenIds = new Set(Array.isArray(registry.hiddenBuiltInIds)
      ? registry.hiddenBuiltInIds
      : []);
    const frames = BUILTIN_FRAMES
      .filter((frame) => !hiddenIds.has(frame.id))
      .map((frame) => {
        const override = overrides[frame.id];
        return override
          ? { ...frame, ...override, slots: override.slots }
          : frame;
      })
      .concat(registry.frames);
    FRAMES.splice(0, FRAMES.length, ...frames);
    global.ArcherCustomFrames = registry.frames;
    global.ArcherFrameOverrides = overrides;
    global.ArcherHiddenBuiltInFrames = Array.from(hiddenIds);
  }
  function setCustomFrames(frames) {
    if (!Array.isArray(frames)) {
      throw new TypeError('Custom frames must be an array.');
    }
    setFrameRegistry({
      frames,
      overrides: global.ArcherFrameOverrides || {},
      hiddenBuiltInIds: global.ArcherHiddenBuiltInFrames || []
    });
  }
  setFrameRegistry({
    frames: Array.isArray(global.ArcherCustomFrames) ? global.ArcherCustomFrames : [],
    overrides: global.ArcherFrameOverrides || {},
    hiddenBuiltInIds: global.ArcherHiddenBuiltInFrames || []
  });
  function getFrame(id) {
    return FRAMES.find((f) => f.id === id) || FRAMES[0] || null;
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
    if (!frame?.background) {
      ctx.clearRect(0, 0, w, h);
      return;
    }
    const img = await loadImage(frame.background);
    (opts.fit === 'contain' ? drawContained : drawStretched)(ctx, img, 0, 0, w, h);
  }
  async function drawOverlay(ctx, frameId, w, h, opts = {}) {
    const frame = getFrame(frameId);
    if (!frame?.overlay) return;
    const img = await loadImage(frame.overlay);
    const chroma = frame.overlayChromaKey;
    if (!chroma?.enabled) {
      (opts.fit === 'contain' ? drawContained : drawStretched)(ctx, img, 0, 0, w, h);
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w));
    canvas.height = Math.max(1, Math.round(h));
    const keyCtx = canvas.getContext('2d', { willReadFrequently: true });
    if (!keyCtx) {
      (opts.fit === 'contain' ? drawContained : drawStretched)(ctx, img, 0, 0, w, h);
      return;
    }
    (opts.fit === 'contain' ? drawContained : drawStretched)(keyCtx, img, 0, 0, canvas.width, canvas.height);
    const pixels = keyCtx.getImageData(0, 0, canvas.width, canvas.height);
    const data = pixels.data;
    const hex = /^#[0-9a-fA-F]{6}$/.test(String(chroma.color || ''))
      ? String(chroma.color).toUpperCase()
      : '#00FF00';
    const kr = parseInt(hex.slice(1, 3), 16);
    const kg = parseInt(hex.slice(3, 5), 16);
    const kb = parseInt(hex.slice(5, 7), 16);
    const similarity = Math.max(0, Math.min(100, Number(chroma.similarity ?? 35)));
    const softness = Math.max(0, Math.min(100, Number(chroma.softness ?? 12)));
    const threshold = Math.max(1, 441.672955 * similarity / 100);
    const softnessDistance = threshold * softness / 100;
    const inner = Math.max(0, threshold - softnessDistance);
    const outer = threshold + softnessDistance;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      const distance = Math.sqrt(
        (data[i] - kr) ** 2 +
        (data[i + 1] - kg) ** 2 +
        (data[i + 2] - kb) ** 2
      );
      if (distance <= inner) {
        data[i + 3] = 0;
      } else if (distance < outer) {
        const blend = (distance - inner) / Math.max(1, outer - inner);
        data[i + 3] = Math.round(data[i + 3] * blend);
      }
    }
    keyCtx.putImageData(pixels, 0, 0);
    ctx.drawImage(canvas, 0, 0);
  }
  function preloadFrame(frameId) {
    const frame = getFrame(frameId);
    if (!frame) return Promise.resolve([]);
    return Promise.all(
      [frame.background, frame.overlay].filter(Boolean).map(loadImage)
    );
  }
  /** Pixel rects for all photo slots at canvas size (w, h) — geometry only. */
  function getSlots(frameId, w, h) {
    const frame = getFrame(frameId);
    if (!frame) return [];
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
    if (!frame?.slots[index]) return 1 / 3;
    const s = frame.slots[index];
    const dimensions = getFrameDimensions(getFrameFormat(frameId));
    return (s.w * dimensions.width) / (s.h * dimensions.height);
  }
  function formatStampDate(date) {
    const day = String(date.getDate()).padStart(2, '0');
    const month = date.toLocaleDateString('en-US', { month: 'short' }).replace('.', '').toUpperCase();
    const year = String(date.getFullYear()).slice(-2);
    return `${day}${month}${year}`;
  }
  function drawStamp(ctx, frameId, canvasW, canvasH, stampData = {}) {
    const frame = getFrame(frameId);
    if (!frame) return;
    const stamps = Array.isArray(frame.stamps) && frame.stamps.length
      ? frame.stamps
      : (frame.stamp ? [frame.stamp] : []);
    const now = stampData.date instanceof Date ? stampData.date : new Date();
    const queueNumber = String(stampData.queueNumber || '').trim();
    const photoCode = String(stampData.photoCode || stampData.sessionNumber || '').trim();
    const sessionNumber = queueNumber || photoCode;
    const dimensions = getFrameDimensions(getFrameFormat(frameId));
    const scale = Math.max(canvasW / dimensions.width, canvasH / dimensions.height);
    stamps.forEach((stamp) => {
      if (stamp?.enabled !== true) return;
      const values = {
        DATE: stamp.date ? formatStampDate(now) : '',
        TIME: stamp.time ? now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '',
        SESSION: stamp.session && sessionNumber ? `Session ${sessionNumber}` : '',
        PHOTO_CODE: photoCode,
        QUEUE: queueNumber,
        NAME: String(stampData.name || '').trim(),
        SECTION: String(stampData.section || '').trim()
      };
      let stampText = String(stamp.template || '{{DATE}}  {{TIME}}\n{{SESSION}}');
      Object.entries(values).forEach(([key, value]) => {
        stampText = stampText.split(`{{${key}}}`).join(value);
      });
      stampText = stampText.replace(/[ \t]*\n[ \t]*\n+/g, '\n').replace(/[ \t]+$/gm, '').trim();
      if (!stampText) return;
      const cx = canvasW * Math.max(0, Math.min(100, Number(stamp.x ?? 50))) / 100;
      const cy = canvasH * Math.max(0, Math.min(100, Number(stamp.y ?? 96))) / 100;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((Math.max(-180, Math.min(180, Number(stamp.rotation ?? 0))) * Math.PI) / 180);
      ctx.font = `${Math.max(8, Math.min(200, Number(stamp.size ?? 28))) * scale}px "${stamp.font || 'Arial'}", sans-serif`;
      ctx.fillStyle = stamp.color || '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lines = stampText.split('\n');
      const lineHeight = (Math.max(8, Math.min(200, Number(stamp.size ?? 28))) * scale) * 1.25;
      const startY = -((lines.length - 1) * lineHeight) / 2;
      lines.forEach((line, index) => ctx.fillText(line, 0, startY + index * lineHeight));
      ctx.restore();
    });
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
    if (!frame) return;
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
    BUILTIN_FRAMES,
    FRAMES,
    setFrameRegistry,
    setCustomFrames,
    FILTERS,
    getFrame,
    getFrameFormat,
    getFrameDimensions,
    loadImage,
    preloadFrame,
    drawBackground,
    drawOverlay,
    getSlots,
    getSlotAspect,
    getSlotAspectRatio: getSlotAspect, // alias
    drawImageCover,
    drawStamp,
    drawSlot,
    getPlaceholderImage
  };
})(window);