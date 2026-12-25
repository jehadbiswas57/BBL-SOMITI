/**
 * Client-side automatic signature background remover.
 * Removes white/paper/shadow background from uploaded signature images,
 * crops tightly around ink strokes, and outputs a lightweight transparent PNG data URL.
 */

export async function removeSignatureBackground(
  file: File,
  options?: { sensitivity?: number; maxWidth?: number; maxHeight?: number }
): Promise<string> {
  const sensitivity = options?.sensitivity ?? 42; // higher = removes slightly darker paper shadows
  const maxWidth = options?.maxWidth ?? 380;
  const maxHeight = options?.maxHeight ?? 150;

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('স্বাক্ষরের ছবি পড়া যায়নি।'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('ছবিটি সঠিক ফরম্যাটে নেই।'));
    el.src = dataUrl;
  });

  const srcW = Math.max(1, img.naturalWidth || img.width);
  const srcH = Math.max(1, img.naturalHeight || img.height);
  const scale = Math.min(1, maxWidth / srcW, maxHeight / srcH);
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return dataUrl;

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  // Sample border paper luminance to adapt to off-white or slightly shaded photos
  const borderLums: number[] = [];
  const stepX = Math.max(1, Math.floor(w / 40));
  const stepY = Math.max(1, Math.floor(h / 25));
  for (let x = 0; x < w; x += stepX) {
    for (const y of [0, 1, h - 2, h - 1]) {
      if (y < 0 || y >= h) continue;
      const idx = (y * w + x) * 4;
      if (data[idx + 3] > 20) {
        borderLums.push(0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]);
      }
    }
  }
  for (let y = 0; y < h; y += stepY) {
    for (const x of [0, 1, w - 2, w - 1]) {
      if (x < 0 || x >= w) continue;
      const idx = (y * w + x) * 4;
      if (data[idx + 3] > 20) {
        borderLums.push(0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]);
      }
    }
  }

  let bgLum = 238;
  if (borderLums.length > 0) {
    borderLums.sort((a, b) => a - b);
    // Use median of upper half of border pixels so edge ink doesn't skew paper estimate
    bgLum = borderLums[Math.floor(borderLums.length * 0.65)] || 238;
    if (bgLum < 120) bgLum = 230;
  }

  const applyPass = (offset: number): { keptPixels: number; outData: Uint8ClampedArray } => {
    const out = new Uint8ClampedArray(data);
    const cutoff = Math.min(244, Math.max(110, bgLum - offset));
    const feather = 26;
    let keptPixels = 0;

    for (let i = 0; i < out.length; i += 4) {
      const r = out[i];
      const g = out[i + 1];
      const b = out[i + 2];
      const a = out[i + 3];
      if (a < 15) {
        out[i + 3] = 0;
        continue;
      }

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const chroma = maxC - minC;

      // Strongly colorful ink (e.g. blue ballpoint pen) stays even if moderately bright
      const effectiveLum = chroma > 35 ? lum - chroma * 0.45 : lum;

      if (effectiveLum >= cutoff) {
        out[i + 3] = 0;
      } else if (effectiveLum > cutoff - feather) {
        const ratio = (cutoff - effectiveLum) / feather;
        const nextAlpha = Math.round(Math.min(a, ratio * 255));
        out[i + 3] = nextAlpha;
        // Deepen edge stroke slightly for clean contrast
        out[i] = Math.max(0, Math.round(r * 0.75));
        out[i + 1] = Math.max(0, Math.round(g * 0.75));
        out[i + 2] = Math.max(0, Math.round(b * 0.75));
        if (nextAlpha > 20) keptPixels++;
      } else {
        out[i + 3] = a;
        // Crisp dark ink enhancement while preserving blue/black pen hue
        out[i] = Math.max(0, Math.round(r * 0.62));
        out[i + 1] = Math.max(0, Math.round(g * 0.62));
        out[i + 2] = Math.max(0, Math.round(b * 0.62));
        keptPixels++;
      }
    }
    return { keptPixels, outData: out };
  };

  let pass = applyPass(sensitivity);
  // If image had very faint ink and too few pixels survived, retry with gentler threshold
  if (pass.keptPixels < 25) {
    pass = applyPass(Math.max(14, Math.round(sensitivity * 0.45)));
  }

  for (let i = 0; i < data.length; i++) {
    data[i] = pass.outData[i];
  }
  ctx.putImageData(imageData, 0, 0);

  // Tightly crop transparent bounding box around the signature strokes
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 18) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX >= minX && maxY >= minY) {
    const pad = 6;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(w - sx, maxX - minX + 1 + pad * 2);
    const sh = Math.min(h - sy, maxY - minY + 1 + pad * 2);
    const cropped = document.createElement('canvas');
    cropped.width = sw;
    cropped.height = sh;
    const cctx = cropped.getContext('2d');
    if (cctx) {
      cctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
      return cropped.toDataURL('image/png');
    }
  }

  return canvas.toDataURL('image/png');
}
