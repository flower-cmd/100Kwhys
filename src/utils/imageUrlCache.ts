import { getImageBlob } from '../db/storage';

const urlCache = new Map<string, string>();
const pendingLoads = new Map<string, Promise<string | null>>();

export function registerImageBlobUrl(imageId: string, blob: Blob): string {
  const existing = urlCache.get(imageId);
  if (existing) {
    URL.revokeObjectURL(existing);
  }
  const url = URL.createObjectURL(blob);
  urlCache.set(imageId, url);
  return url;
}

export function getCachedImageUrl(imageId: string): string | undefined {
  return urlCache.get(imageId);
}

export async function loadImageObjectUrl(imageId: string): Promise<string | null> {
  const existing = urlCache.get(imageId);
  if (existing) return existing;

  const inflight = pendingLoads.get(imageId);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      const stored = await getImageBlob(imageId);
      if (!stored) return null;
      const url = URL.createObjectURL(stored.blob);
      urlCache.set(imageId, url);
      return url;
    } finally {
      pendingLoads.delete(imageId);
    }
  })();

  pendingLoads.set(imageId, task);
  return task;
}

export function revokeImageObjectUrl(imageId: string): void {
  const existing = urlCache.get(imageId);
  if (existing) {
    URL.revokeObjectURL(existing);
    urlCache.delete(imageId);
  }
}

export function clearAllImageObjectUrls(): void {
  for (const url of urlCache.values()) {
    URL.revokeObjectURL(url);
  }
  urlCache.clear();
}
