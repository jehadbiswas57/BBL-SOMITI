/**
 * Client-side canvas image compression utility.
 * Downscales large images (from smartphone cameras or high-res scanners) to web-optimized dimensions
 * and compresses as JPEG with adaptive quality so base64 payloads remain crisp and compact for cloud & offline storage.
 */
export async function compressImageFile(
  fileOrBase64: File | string,
  maxWidth = 800,
  maxHeight = 800,
  quality = 0.65,
  maxDataUrlChars = 135_000
): Promise<string> {
  return new Promise((resolve) => {
    const processSrc = (src: string) => {
      // If it's already a tiny string or not an image, return as is
      if (!src || (!src.startsWith('data:image/') && typeof fileOrBase64 !== 'string')) {
        resolve(src);
        return;
      }

      const safeMaxW = Math.max(64, Number.isFinite(maxWidth) ? maxWidth : 800);
      const safeMaxH = Math.max(64, Number.isFinite(maxHeight) ? maxHeight : 800);
      const safeQuality = Math.min(0.95, Math.max(0.2, Number.isFinite(quality) ? quality : 0.65));

      const img = new Image();
      img.onload = () => {
        const renderAt = (targetW: number, targetH: number, q: number): string | null => {
          let width = img.width;
          let height = img.height;

          if (width > targetW || height > targetH) {
            if (width / targetW > height / targetH) {
              height = Math.round((height * targetW) / width);
              width = targetW;
            } else {
              width = Math.round((width * targetH) / height);
              height = targetH;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext('2d');
          if (!ctx) return null;

          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          try {
            return canvas.toDataURL('image/jpeg', q);
          } catch {
            return null;
          }
        };

        const attempts: Array<[number, number, number]> = [
          [safeMaxW, safeMaxH, safeQuality],
          [Math.min(safeMaxW, 680), Math.min(safeMaxH, 680), Math.min(safeQuality, 0.55)],
          [Math.min(safeMaxW, 560), Math.min(safeMaxH, 560), 0.45],
          [Math.min(safeMaxW, 440), Math.min(safeMaxH, 440), 0.38],
          [Math.min(safeMaxW, 360), Math.min(safeMaxH, 360), 0.32],
        ];

        let best = '';
        for (const [w, h, q] of attempts) {
          const candidate = renderAt(w, h, q);
          if (!candidate) {
            resolve(src.length <= 500_000 ? src : '');
            return;
          }
          best = candidate;
          if (candidate.length <= maxDataUrlChars) {
            resolve(candidate);
            return;
          }
        }
        resolve(best || (src.length <= 500_000 ? src : ''));
      };

      img.onerror = () => {
        resolve(src.length <= 500_000 ? src : '');
      };

      img.src = src;
    };

    if (typeof fileOrBase64 === 'string') {
      processSrc(fileOrBase64);
    } else {
      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as string;
        processSrc(result);
      };
      reader.onerror = () => {
        resolve('');
      };
      reader.readAsDataURL(fileOrBase64);
    }
  });
}
