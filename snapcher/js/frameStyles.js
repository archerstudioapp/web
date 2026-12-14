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
  const FILTER_PRESETS = [
    { id: 'none', label: 'Original', kind: 'photo', cssFilter: 'none', swatch: 'linear-gradient(135deg,#d5e0e8 0 34%,#d9a07a 34% 64%,#617b6d 64%)' },
    { id: 'classicBlack', label: 'Classic Black', kind: 'photo', cssFilter: 'grayscale(1) contrast(1.35) brightness(0.92)', swatch: 'linear-gradient(135deg,#c8c8c8 0 34%,#777 34% 64%,#242424 64%)' },
    { id: 'blackAndWhite', label: 'Black & White', kind: 'photo', cssFilter: 'grayscale(1) contrast(1.05) brightness(1.02)', swatch: 'linear-gradient(135deg,#eee 0 34%,#999 34% 64%,#222 64%)' },
    { id: 'sepia', label: 'Sepia', kind: 'photo', cssFilter: 'sepia(0.75) saturate(1.15) contrast(1.05) brightness(1.02)', swatch: 'linear-gradient(135deg,#e7d4b0 0 34%,#aa7752 34% 64%,#51402d 64%)' },
    { id: 'nostalgic', label: 'Nostalgic', kind: 'photo', cssFilter: 'sepia(0.35) saturate(1.25) contrast(1.08) brightness(1.05) hue-rotate(-8deg)', swatch: 'linear-gradient(135deg,#ead8a9 0 34%,#ba9072 34% 64%,#657363 64%)' },
    { id: 'vintageFilm', label: 'Vintage Film', kind: 'photo', cssFilter: 'contrast(1.1) saturate(0.85) brightness(0.95) sepia(0.15) hue-rotate(-6deg)', swatch: 'linear-gradient(135deg,#d9c7a6 0 34%,#9b7955 34% 64%,#3f5147 64%)' },
    { id: 'noir', label: 'Noir', kind: 'photo', cssFilter: 'grayscale(1) contrast(1.5) brightness(0.85)', swatch: 'linear-gradient(135deg,#f3f3f3 0 34%,#777 34% 64%,#080808 64%)' },
    { id: 'fadedPastel', label: 'Faded Pastel', kind: 'photo', cssFilter: 'saturate(0.65) brightness(1.08) contrast(0.92)', swatch: 'linear-gradient(135deg,#e9d8d1 0 34%,#c9aaa0 34% 64%,#a7b6ac 64%)' },
    { id: 'goldenHour', label: 'Golden Hour', kind: 'photo', cssFilter: 'sepia(0.25) saturate(1.4) brightness(1.05) hue-rotate(-10deg)', swatch: 'linear-gradient(135deg,#ffdfa0 0 34%,#de985b 34% 64%,#786246 64%)' },
    { id: 'coolBlue', label: 'Cool Blue', kind: 'photo', cssFilter: 'saturate(1.1) brightness(1.02) hue-rotate(8deg) contrast(1.05)', swatch: 'linear-gradient(135deg,#d7e8f4 0 34%,#7b9fbb 34% 64%,#344b63 64%)' },
    { id: 'softPortrait', label: 'Soft Portrait', kind: 'photo', cssFilter: 'brightness(1.08) contrast(0.94) saturate(0.88)', swatch: 'linear-gradient(135deg,#f1d8c8 0 34%,#d89d80 34% 64%,#8d756e 64%)' },
    { id: 'vivid', label: 'Vivid', kind: 'photo', cssFilter: 'saturate(1.35) contrast(1.08) brightness(1.02)', swatch: 'linear-gradient(135deg,#ffd23f 0 34%,#ef476f 34% 64%,#118ab2 64%)' },
    { id: 'matteFilm', label: 'Matte Film', kind: 'photo', cssFilter: 'contrast(0.9) brightness(1.08) saturate(0.82)', swatch: 'linear-gradient(135deg,#ded6c8 0 34%,#a9917c 34% 64%,#59665b 64%)' },
    { id: 'warmFilm', label: 'Warm Film', kind: 'photo', cssFilter: 'sepia(0.18) saturate(1.12) contrast(1.05) brightness(1.02)', swatch: 'linear-gradient(135deg,#ffe0a3 0 34%,#d78b5e 34% 64%,#715242 64%)' },
    { id: 'portraWarm', label: 'Portra Warm', kind: 'photo', cssFilter: 'sepia(0.12) saturate(0.92) contrast(0.96) brightness(1.06) hue-rotate(-5deg)', swatch: 'linear-gradient(135deg,#f4d7b4 0 34%,#c88d70 34% 64%,#7d7566 64%)' },
    { id: 'velviaVivid', label: 'Velvia Vivid', kind: 'photo', cssFilter: 'saturate(1.5) contrast(1.12) brightness(1.02)', swatch: 'linear-gradient(135deg,#ffcf52 0 34%,#e84062 34% 64%,#287bb0 64%)' },
    { id: 'tealAmber', label: 'Teal & Amber', kind: 'photo', cssFilter: 'sepia(0.16) saturate(1.2) contrast(1.08) hue-rotate(-14deg)', swatch: 'linear-gradient(135deg,#f5c27b 0 34%,#c06c50 34% 64%,#287c82 64%)' },
    { id: 'cyberNeon', label: 'Cyber Neon', kind: 'photo', cssFilter: 'saturate(1.5) contrast(1.14) hue-rotate(18deg)', swatch: 'linear-gradient(135deg,#ff5ab5 0 34%,#7855e8 34% 64%,#23c9dc 64%)' },
    { id: 'moodyTeal', label: 'Moody Teal', kind: 'photo', cssFilter: 'saturate(1.02) contrast(1.14) brightness(0.94) hue-rotate(10deg)', swatch: 'linear-gradient(135deg,#b6c8be 0 34%,#527c7e 34% 64%,#263d4a 64%)' },
    { id: 'polaroidFade', label: 'Polaroid Fade', kind: 'photo', cssFilter: 'sepia(0.12) saturate(0.78) contrast(0.9) brightness(1.1)', swatch: 'linear-gradient(135deg,#f3e7d2 0 34%,#c9a88b 34% 64%,#7d8171 64%)' },
    { id: 'cleanPortrait', label: 'Clean Portrait', kind: 'photo', cssFilter: 'brightness(1.05) contrast(0.96) saturate(0.94)', swatch: 'linear-gradient(135deg,#f4dcca 0 34%,#cf9e80 34% 64%,#83918a 64%)' },
    { id: 'lark', label: 'Lark Inspired', kind: 'photo', cssFilter: 'brightness(1.08) contrast(0.94) saturate(0.88)', swatch: 'linear-gradient(135deg,#e6dfbf 0 34%,#c49b78 34% 64%,#78928c 64%)' },
    { id: 'gingham', label: 'Gingham Inspired', kind: 'photo', cssFilter: 'brightness(1.06) contrast(0.92) saturate(0.9) hue-rotate(-5deg)', swatch: 'linear-gradient(135deg,#e8d9bf 0 34%,#c58d78 34% 64%,#82918a 64%)' },
    { id: 'moon', label: 'Moon Inspired', kind: 'photo', cssFilter: 'grayscale(1) contrast(0.96) brightness(1.1)', swatch: 'linear-gradient(135deg,#f0f0f0 0 34%,#a4a4a4 34% 64%,#424242 64%)' },
    { id: 'juno', label: 'Juno Inspired', kind: 'photo', cssFilter: 'contrast(1.12) saturate(1.22) brightness(1.02)', swatch: 'linear-gradient(135deg,#f4d15d 0 34%,#db6f65 34% 64%,#457f98 64%)' },
    { id: 'crema', label: 'Crema Inspired', kind: 'photo', cssFilter: 'sepia(0.18) contrast(0.94) brightness(1.06) saturate(0.92)', swatch: 'linear-gradient(135deg,#f2dfbd 0 34%,#c89b73 34% 64%,#78806d 64%)' },
    { id: 'fxOldFilm', label: 'Old Film · Live', kind: 'webgl', pixiFilter: 'OldFilmFilter', swatch: 'linear-gradient(135deg,#e6cf9a 0 34%,#8c7146 34% 64%,#332c22 64%)' },
    { id: 'fxCrt', label: 'CRT · Live', kind: 'webgl', pixiFilter: 'CRTFilter', swatch: 'repeating-linear-gradient(0deg,#183c52 0 3px,#3c8292 3px 4px)' },
    { id: 'fxGlitch', label: 'Glitch · Live', kind: 'webgl', pixiFilter: 'GlitchFilter', swatch: 'linear-gradient(135deg,#ee315d 0 34%,#f8e448 34% 64%,#2987d3 64%)' },
    { id: 'fxRgbSplit', label: 'RGB Split · Live', kind: 'webgl', pixiFilter: 'RGBSplitFilter', swatch: 'linear-gradient(135deg,#ff3c64 0 34%,#48e2cc 34% 64%,#4253dc 64%)' },
    { id: 'fxBulge', label: 'Bulge & Pinch · Live', kind: 'webgl', pixiFilter: 'BulgePinchFilter', swatch: 'radial-gradient(circle,#fff 0 15%,#73a7cb 16% 45%,#202e57 75%)' },
    { id: 'fxTwist', label: 'Twist · Live', kind: 'webgl', pixiFilter: 'TwistFilter', swatch: 'conic-gradient(#f75c68,#edc34a,#58bca5,#5965c9,#f75c68)' },
    { id: 'fxPixelate', label: 'Pixelate · Live', kind: 'webgl', pixiFilter: 'PixelateFilter', swatch: 'linear-gradient(90deg,#f0644f 50%,#263e78 50%) 0 0/12px 12px' },
    { id: 'fxHalftone', label: 'Halftone · Live', kind: 'webgl', pixiFilter: 'DotFilter', swatch: 'radial-gradient(#172238 1px,transparent 1.5px) 0 0/5px 5px,#e6bc53' },
    { id: 'fxAscii', label: 'ASCII · Live', kind: 'webgl', pixiFilter: 'AsciiFilter', swatch: 'repeating-linear-gradient(90deg,#152641 0 2px,#e5e9ef 2px 4px)' },
    { id: 'fxGodray', label: 'God Rays · Live', kind: 'webgl', pixiFilter: 'GodrayFilter', swatch: 'radial-gradient(circle at 30% 25%,#fff5b4,#e8a34a 30%,#383e69 75%)' },
    { id: 'fxBloom', label: 'Bloom · Live', kind: 'webgl', pixiFilter: 'BloomFilter', swatch: 'radial-gradient(circle,#fff7bc,#f4a44b 35%,#583c84 75%)' },
    { id: 'fxAdvancedBloom', label: 'Advanced Bloom · Live', kind: 'webgl', pixiFilter: 'AdvancedBloomFilter', swatch: 'radial-gradient(circle,#fff,#ff7997 30%,#493a90 75%)' },
    { id: 'fxOutline', label: 'Outline · Live', kind: 'webgl', pixiFilter: 'OutlineFilter', swatch: 'linear-gradient(135deg,#fbf5e8 0 34%,#f18a5e 34% 64%,#304b74 64%)' },
    { id: 'fxCrossHatch', label: 'Crosshatch · Live', kind: 'webgl', pixiFilter: 'CrossHatchFilter', swatch: 'repeating-linear-gradient(45deg,#333 0 2px,#eee 2px 5px)' },
    { id: 'fxEmboss', label: 'Emboss · Live', kind: 'webgl', pixiFilter: 'EmbossFilter', swatch: 'linear-gradient(135deg,#f3f4f6 0 34%,#9ca3af 34% 64%,#4b5563 64%)' },
    { id: 'fxShockwave', label: 'Shockwave · Live', kind: 'webgl', pixiFilter: 'ShockwaveFilter', swatch: 'radial-gradient(circle,transparent 35%,#f4cb64 36% 40%,#4a75a4 41% 65%,#26314e 66%)' },
    { id: 'fxZoomBlur', label: 'Zoom Blur · Live', kind: 'webgl', pixiFilter: 'ZoomBlurFilter', swatch: 'radial-gradient(circle,#f9e3b4 0 15%,#ec7c57 16% 36%,#514d91 70%)' },
    { id: 'fxRadialBlur', label: 'Radial Blur · Live', kind: 'webgl', pixiFilter: 'RadialBlurFilter', swatch: 'conic-gradient(#f2cf66,#e8765b,#7c63a8,#67a9a0,#f2cf66)' },
    { id: 'fxTiltShift', label: 'Tilt Shift · Live', kind: 'webgl', pixiFilter: 'TiltShiftFilter', swatch: 'linear-gradient(0deg,#486b84 0 30%,#e9c27b 48%,#72956e 70%)' },
    { id: 'fxAdjustment', label: 'Color Adjust · Live', kind: 'webgl', pixiFilter: 'AdjustmentFilter', swatch: 'linear-gradient(135deg,#f2d36a 0 34%,#ea715e 34% 64%,#387e9c 64%)' }
  ];
  const FILTERS = Object.fromEntries(FILTER_PRESETS.map((preset) => [
    preset.id,
    preset.kind === 'photo' ? preset.cssFilter : 'none'
  ]));
  const FILTER_PRESETS_BY_ID = new Map(FILTER_PRESETS.map((preset) => [preset.id, preset]));
  function getFilterPreset(id) {
    return FILTER_PRESETS_BY_ID.get(id) || null;
  }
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
  const placeholderImages = new Map();
  function getPlaceholderImage(fillStyle = 'rgba(0,0,0,0.16)') {
    if (placeholderImages.has(fillStyle)) return placeholderImages.get(fillStyle);
    const c = document.createElement('canvas');
    c.width = 40;
    c.height = 40;
    const ctx = c.getContext('2d');
    ctx.fillStyle = fillStyle;
    ctx.fillRect(0, 0, 40, 40);
    placeholderImages.set(fillStyle, c);
    return c;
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
    FILTER_PRESETS,
    getFilterPreset,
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