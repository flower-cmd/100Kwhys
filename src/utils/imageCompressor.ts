export interface CompressedImageResult {
  blob: Blob;
  mimeType: string;
  extension: string;
  size: number;
  originalSize: number;
  width: number;
  height: number;
}

const TARGET_MAX_BYTES = 200 * 1024; // 200 KB
const MAX_DIMENSION = 1600;
const MIN_DIMENSION = 480;

let cachedWebpSupport: boolean | null = null;

function supportsWebpEncoding(): boolean {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    const dataUrl = canvas.toDataURL('image/webp');
    cachedWebpSupport = dataUrl.startsWith('data:image/webp');
  } catch {
    cachedWebpSupport = false;
  }
  return cachedWebpSupport;
}

async function loadImageSource(
  file: Blob
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('無法讀取圖片內容'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('圖片壓縮失敗'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

/**
 * Automatically resizes and compresses an image to WebP (<= 200KB target),
 * with transparent fallback to JPEG if the browser does not support WebP encoding.
 */
export async function compressImage(input: File | Blob): Promise<CompressedImageResult> {
  const originalSize = input.size;
  const useWebp = supportsWebpEncoding();
  const mimeType = useWebp ? 'image/webp' : 'image/jpeg';
  const extension = useWebp ? 'webp' : 'jpg';

  const source = await loadImageSource(input);

  try {
    let width = source.width;
    let height = source.height;

    const longestSide = Math.max(width, height);
    if (longestSide > MAX_DIMENSION) {
      const ratio = MAX_DIMENSION / longestSide;
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('瀏覽器不支援 Canvas 2D 圖片處理');
    }

    const renderAndEncode = async (w: number, h: number, quality: number): Promise<Blob> => {
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      if (!useWebp) {
        // Fill white background for JPEG to avoid black transparent regions
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }
      source.draw(ctx, w, h);
      return canvasToBlob(canvas, mimeType, quality);
    };

    const qualities = [0.85, 0.76, 0.68, 0.58, 0.48];
    let bestBlob: Blob | null = null;
    let finalWidth = width;
    let finalHeight = height;

    // Step 1: Adjust quality at initial dimensions
    for (const q of qualities) {
      const blob = await renderAndEncode(width, height, q);
      bestBlob = blob;
      finalWidth = width;
      finalHeight = height;
      if (blob.size <= TARGET_MAX_BYTES) {
        break;
      }
    }

    // Step 2: If still above 200KB, scale down iteratively
    while (bestBlob && bestBlob.size > TARGET_MAX_BYTES && Math.max(width, height) > MIN_DIMENSION) {
      width = Math.max(1, Math.round(width * 0.78));
      height = Math.max(1, Math.round(height * 0.78));
      const blob = await renderAndEncode(width, height, 0.6);
      bestBlob = blob;
      finalWidth = width;
      finalHeight = height;
      if (blob.size <= TARGET_MAX_BYTES) {
        break;
      }
      const lower = await renderAndEncode(width, height, 0.46);
      bestBlob = lower;
      if (lower.size <= TARGET_MAX_BYTES) {
        break;
      }
    }

    if (!bestBlob) {
      throw new Error('圖片壓縮未產生有效輸出');
    }

    return {
      blob: bestBlob,
      mimeType: bestBlob.type || mimeType,
      extension,
      size: bestBlob.size,
      originalSize,
      width: finalWidth,
      height: finalHeight,
    };
  } finally {
    source.cleanup();
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('轉換圖片格式失敗'));
      }
    };
    reader.onerror = () => reject(new Error('讀取圖片失敗'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const header = parts[0] || '';
  const body = parts[1] || '';
  const mimeMatch = header.match(/data:([^;]+);base64/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/webp';
  const binary = atob(body);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}
