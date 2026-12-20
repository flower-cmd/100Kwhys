import type {
  BackupPayload,
  DeletedRecord,
  DriveSyncConfig,
  Note,
  NoteImage,
  NoteSource,
  StoredImage,
} from '../types/note';
import { DEFAULT_CATEGORIES, DEFAULT_DRIVE_FOLDER_NAME } from '../types/note';
import { SAMPLE_NOTES } from '../data/sampleNotes';
import { blobToDataUrl, dataUrlToBlob } from '../utils/imageCompressor';

const DB_NAME = '100KwhysDB';
const DB_VERSION = 1;
const STORE_NOTES = 'notes';
const STORE_IMAGES = 'images';
const STORE_META = 'meta';

const META_CATEGORIES = 'categories';
const META_DELETED = 'deletedNotes';
const META_DRIVE_CONFIG = 'driveConfig';
const META_SEEDED = 'seeded';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NOTES)) {
        db.createObjectStore(STORE_NOTES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_IMAGES)) {
        db.createObjectStore(STORE_IMAGES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('無法開啟 IndexedDB'));
    };
  });

  return dbPromise;
}

function txPromise<T>(
  storeNames: string | string[],
  mode: IDBTransactionMode,
  executor: (tx: IDBTransaction) => Promise<T> | void
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeNames, mode);
        let resultValue: T;

        tx.oncomplete = () => resolve(resultValue);
        tx.onerror = () => reject(tx.error || new Error('資料庫讀寫失敗'));
        tx.onabort = () => reject(tx.error || new Error('資料庫交易已中止'));

        Promise.resolve(executor(tx))
          .then((val) => {
            if (val !== undefined) {
              resultValue = val;
            }
          })
          .catch((err) => {
            try {
              tx.abort();
            } catch {
              // ignore
            }
            reject(err);
          });
      })
  );
}

function reqToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB 請求失敗'));
  });
}

export function normalizeSources(raw: unknown): NoteSource[] {
  if (!Array.isArray(raw)) return [];
  const result: NoteSource[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      result.push({ url: item.trim() });
    } else if (item && typeof item === 'object' && 'url' in item) {
      const obj = item as { url?: unknown; label?: unknown };
      if (typeof obj.url === 'string' && obj.url.trim()) {
        const label = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : undefined;
        result.push({ url: obj.url.trim(), label });
      }
    }
  }
  return result;
}

export function normalizeNote(raw: Partial<Note>): Note {
  const now = Date.now();
  const images: NoteImage[] = Array.isArray(raw.images)
    ? raw.images
        .filter((img): img is NoteImage => Boolean(img && typeof img.id === 'string'))
        .map((img) => ({
          id: img.id,
          filename: img.filename || `${img.id}.webp`,
          caption: typeof img.caption === 'string' ? img.caption : '',
          mimeType: img.mimeType || 'image/webp',
          size: typeof img.size === 'number' ? img.size : 0,
          width: img.width,
          height: img.height,
          driveFileId: img.driveFileId,
          createdAt: typeof img.createdAt === 'number' ? img.createdAt : now,
        }))
    : [];

  const tags = Array.isArray(raw.tags)
    ? Array.from(
        new Set(
          raw.tags
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.replace(/^#+/, '').trim())
            .filter(Boolean)
        )
      )
    : [];

  const cleanParentId =
    typeof raw.parentId === 'string' && raw.parentId.trim() && raw.parentId !== raw.id
      ? raw.parentId.trim()
      : undefined;

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `why_${now}`,
    parentId: cleanParentId,
    title: typeof raw.title === 'string' ? raw.title.trim() : '未命名問題',
    category: typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim() : DEFAULT_CATEGORIES[0],
    tags,
    status: raw.status === 'pending' ? 'pending' : 'solved',
    content: typeof raw.content === 'string' ? raw.content : '',
    images,
    sources: normalizeSources(raw.sources),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
    isSample: raw.isSample === true ? true : undefined,
  };
}

async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_META, 'readonly');
  const record = await reqToPromise<{ key: string; value: T } | undefined>(
    tx.objectStore(STORE_META).get(key)
  );
  return record?.value;
}

async function setMeta<T>(key: string, value: T): Promise<void> {
  await txPromise<void>(STORE_META, 'readwrite', (tx) => {
    tx.objectStore(STORE_META).put({ key, value });
  });
}

export async function getAllNotes(): Promise<Note[]> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_NOTES, 'readonly');
  const rawNotes = await reqToPromise<Note[]>(tx.objectStore(STORE_NOTES).getAll());
  return rawNotes.map((n) => normalizeNote(n)).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function putNote(note: Note): Promise<void> {
  const normalized = normalizeNote(note);
  await txPromise<void>(STORE_NOTES, 'readwrite', (tx) => {
    tx.objectStore(STORE_NOTES).put(normalized);
  });
}

export async function replaceAllNotes(notes: Note[]): Promise<void> {
  const normalized = notes.map((n) => normalizeNote(n));
  await txPromise<void>(STORE_NOTES, 'readwrite', (tx) => {
    const store = tx.objectStore(STORE_NOTES);
    store.clear();
    for (const note of normalized) {
      store.put(note);
    }
  });
}

export async function deleteNoteFromStore(id: string): Promise<void> {
  await txPromise<void>(STORE_NOTES, 'readwrite', (tx) => {
    tx.objectStore(STORE_NOTES).delete(id);
  });
}

export async function getImageBlob(id: string): Promise<StoredImage | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_IMAGES, 'readonly');
  return reqToPromise<StoredImage | undefined>(tx.objectStore(STORE_IMAGES).get(id));
}

export async function putImageBlob(image: StoredImage): Promise<void> {
  await txPromise<void>(STORE_IMAGES, 'readwrite', (tx) => {
    tx.objectStore(STORE_IMAGES).put(image);
  });
}

export async function deleteImageBlob(id: string): Promise<void> {
  await txPromise<void>(STORE_IMAGES, 'readwrite', (tx) => {
    tx.objectStore(STORE_IMAGES).delete(id);
  });
}

export async function getAllImageIds(): Promise<string[]> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_IMAGES, 'readonly');
  const keys = await reqToPromise<IDBValidKey[]>(tx.objectStore(STORE_IMAGES).getAllKeys());
  return keys.map((k) => String(k));
}

export async function getCategories(): Promise<string[]> {
  const saved = await getMeta<string[]>(META_CATEGORIES);
  if (Array.isArray(saved) && saved.length > 0) {
    return saved;
  }
  return [...DEFAULT_CATEGORIES];
}

export async function saveCategories(categories: string[]): Promise<void> {
  const clean = Array.from(new Set(categories.map((c) => c.trim()).filter(Boolean)));
  await setMeta(META_CATEGORIES, clean.length > 0 ? clean : [...DEFAULT_CATEGORIES]);
}

export async function getDeletedNotes(): Promise<DeletedRecord[]> {
  const saved = await getMeta<DeletedRecord[]>(META_DELETED);
  return Array.isArray(saved) ? saved : [];
}

export async function saveDeletedNotes(records: DeletedRecord[]): Promise<void> {
  await setMeta(META_DELETED, records);
}

export async function getDriveConfig(): Promise<DriveSyncConfig> {
  const saved = await getMeta<Partial<DriveSyncConfig>>(META_DRIVE_CONFIG);
  const envClientId =
    typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.VITE_GOOGLE_CLIENT_ID === 'string'
      ? import.meta.env.VITE_GOOGLE_CLIENT_ID.trim()
      : '';

  return {
    clientId: saved?.clientId ?? envClientId,
    folderName: saved?.folderName?.trim() || DEFAULT_DRIVE_FOLDER_NAME,
    autoSync: saved?.autoSync ?? true,
    folderId: saved?.folderId,
    imagesFolderId: saved?.imagesFolderId,
    dataFileId: saved?.dataFileId,
    lastSyncAt: saved?.lastSyncAt,
    userEmail: saved?.userEmail,
    userName: saved?.userName,
    userPhoto: saved?.userPhoto,
  };
}

export async function saveDriveConfig(config: DriveSyncConfig): Promise<void> {
  await setMeta(META_DRIVE_CONFIG, config);
}

export async function initializeStorage(): Promise<{
  notes: Note[];
  categories: string[];
  deletedNotes: DeletedRecord[];
  driveConfig: DriveSyncConfig;
}> {
  const seeded = await getMeta<boolean>(META_SEEDED);
  let notes = await getAllNotes();
  let categories = await getCategories();

  if (!seeded && notes.length === 0) {
    await replaceAllNotes(SAMPLE_NOTES);
    await saveCategories(DEFAULT_CATEGORIES);
    await setMeta(META_SEEDED, true);
    notes = await getAllNotes();
    categories = [...DEFAULT_CATEGORIES];
  } else if (!seeded) {
    await setMeta(META_SEEDED, true);
  }

  const deletedNotes = await getDeletedNotes();
  const driveConfig = await getDriveConfig();

  return { notes, categories, deletedNotes, driveConfig };
}

export async function exportFullBackup(): Promise<BackupPayload> {
  const [notes, categories] = await Promise.all([getAllNotes(), getCategories()]);
  const embeddedImages: BackupPayload['embeddedImages'] = {};

  for (const note of notes) {
    for (const img of note.images) {
      if (embeddedImages[img.id]) continue;
      const stored = await getImageBlob(img.id);
      if (stored) {
        const dataUrl = await blobToDataUrl(stored.blob);
        embeddedImages[img.id] = {
          mimeType: stored.mimeType || img.mimeType,
          dataUrl,
        };
      }
    }
  }

  return {
    schemaVersion: 1,
    appName: '100Kwhys',
    exportedAt: Date.now(),
    categories,
    notes,
    embeddedImages,
  };
}

export async function importFullBackup(
  rawData: unknown,
  mode: 'merge' | 'replace'
): Promise<{ importedNotes: number; importedImages: number }> {
  if (!rawData || typeof rawData !== 'object') {
    throw new Error('備份檔案格式不正確');
  }

  let incomingNotes: Note[] = [];
  let incomingCategories: string[] = [];
  let embeddedImages: BackupPayload['embeddedImages'] = {};

  if (Array.isArray(rawData)) {
    incomingNotes = rawData.map((n) => normalizeNote(n as Partial<Note>));
  } else {
    const obj = rawData as Partial<BackupPayload>;
    if (!Array.isArray(obj.notes)) {
      throw new Error('找不到有效的筆記資料陣列（notes）');
    }
    incomingNotes = obj.notes.map((n) => normalizeNote(n));
    incomingCategories = Array.isArray(obj.categories)
      ? obj.categories.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
      : [];
    if (obj.embeddedImages && typeof obj.embeddedImages === 'object') {
      embeddedImages = obj.embeddedImages;
    }
  }

  let importedImages = 0;
  for (const [imageId, imgData] of Object.entries(embeddedImages)) {
    if (!imgData?.dataUrl) continue;
    try {
      const blob = dataUrlToBlob(imgData.dataUrl);
      await putImageBlob({
        id: imageId,
        blob,
        mimeType: imgData.mimeType || blob.type || 'image/webp',
        size: blob.size,
        updatedAt: Date.now(),
      });
      importedImages += 1;
    } catch {
      // Skip malformed image data without aborting note import
    }
  }

  const currentNotes = await getAllNotes();
  const currentCategories = await getCategories();

  let finalNotes: Note[];
  if (mode === 'replace') {
    finalNotes = incomingNotes;
  } else {
    const map = new Map<string, Note>();
    for (const note of currentNotes) {
      if (!note.isSample) {
        map.set(note.id, note);
      }
    }
    for (const note of incomingNotes) {
      const existing = map.get(note.id);
      if (!existing || note.updatedAt >= existing.updatedAt) {
        map.set(note.id, note);
      }
    }
    finalNotes = Array.from(map.values());
  }

  const mergedCategories = Array.from(
    new Set([
      ...(mode === 'replace' ? [] : currentCategories),
      ...incomingCategories,
      ...finalNotes.map((n) => n.category),
    ])
  ).filter(Boolean);

  await replaceAllNotes(finalNotes);
  await saveCategories(mergedCategories.length > 0 ? mergedCategories : DEFAULT_CATEGORIES);

  return {
    importedNotes: incomingNotes.length,
    importedImages,
  };
}
