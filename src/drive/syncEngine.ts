import type {
  DeletedRecord,
  DriveDataPayload,
  DriveSyncConfig,
  Note,
  NoteImage,
} from '../types/note';
import { DEFAULT_CATEGORIES, DEFAULT_DRIVE_FOLDER_NAME } from '../types/note';
import {
  deleteImageBlob,
  getAllImageIds,
  getAllNotes,
  getCategories,
  getDeletedNotes,
  getImageBlob,
  normalizeNote,
  putImageBlob,
  replaceAllNotes,
  saveCategories,
  saveDeletedNotes,
  saveDriveConfig,
} from '../db/storage';
import { registerImageBlobUrl, revokeImageObjectUrl } from '../utils/imageUrlCache';
import {
  downloadBinaryFile,
  downloadJsonFile,
  fetchDriveUser,
  findFileInFolder,
  findOrCreateFolder,
  listFilesInFolder,
  trashDriveFile,
  uploadBinaryFile,
  uploadJsonFile,
} from './googleDrive';

const DATA_FILENAME = 'data.json';
const IMAGES_FOLDER_NAME = 'images';
const TOMBSTONE_RETENTION_MS = 180 * 24 * 60 * 60 * 1000; // 180 days

export interface SyncResult {
  notes: Note[];
  categories: string[];
  deletedNotes: DeletedRecord[];
  config: DriveSyncConfig;
  stats: {
    totalNotes: number;
    uploadedImages: number;
    downloadedImages: number;
  };
}

function mergeImagesMeta(primary: NoteImage[], secondary: NoteImage[]): NoteImage[] {
  const secondaryById = new Map<string, NoteImage>();
  for (const img of secondary) {
    secondaryById.set(img.id, img);
  }
  return primary.map((img) => {
    if (img.driveFileId) return img;
    const alt = secondaryById.get(img.id);
    if (alt?.driveFileId) {
      return { ...img, driveFileId: alt.driveFileId };
    }
    return img;
  });
}

function mergeDeletedRecords(
  localDeleted: DeletedRecord[],
  remoteDeleted: DeletedRecord[]
): DeletedRecord[] {
  const cutoff = Date.now() - TOMBSTONE_RETENTION_MS;
  const map = new Map<string, DeletedRecord>();

  for (const rec of [...remoteDeleted, ...localDeleted]) {
    if (!rec?.id || typeof rec.deletedAt !== 'number') continue;
    if (rec.deletedAt < cutoff) continue;

    const existing = map.get(rec.id);
    if (!existing) {
      map.set(rec.id, {
        id: rec.id,
        deletedAt: rec.deletedAt,
        imageIds: rec.imageIds ? [...rec.imageIds] : undefined,
        driveFileIds: rec.driveFileIds ? [...rec.driveFileIds] : undefined,
      });
    } else {
      const mergedImageIds = Array.from(
        new Set([...(existing.imageIds || []), ...(rec.imageIds || [])])
      );
      const mergedDriveIds = Array.from(
        new Set([...(existing.driveFileIds || []), ...(rec.driveFileIds || [])])
      );
      map.set(rec.id, {
        id: rec.id,
        deletedAt: Math.max(existing.deletedAt, rec.deletedAt),
        imageIds: mergedImageIds.length > 0 ? mergedImageIds : undefined,
        driveFileIds: mergedDriveIds.length > 0 ? mergedDriveIds : undefined,
      });
    }
  }

  return Array.from(map.values());
}

/**
 * Performs a full two-way sync directly against the user's own Google Drive folder:
 *   <folderName>/data.json
 *   <folderName>/images/<imageId>.webp
 */
export async function syncWithGoogleDrive(
  accessToken: string,
  config: DriveSyncConfig,
  onProgress?: (statusText: string) => void
): Promise<SyncResult> {
  const folderName = config.folderName.trim() || DEFAULT_DRIVE_FOLDER_NAME;

  onProgress?.('正在驗證 Google 雲端硬碟資料夾...');
  const userInfo = await fetchDriveUser(accessToken);

  const folderId = await findOrCreateFolder(accessToken, folderName, undefined, config.folderId);
  const imagesFolderId = await findOrCreateFolder(
    accessToken,
    IMAGES_FOLDER_NAME,
    folderId,
    config.imagesFolderId
  );

  onProgress?.('正在讀取雲端資料...');
  const existingDataFileId = await findFileInFolder(
    accessToken,
    folderId,
    DATA_FILENAME,
    config.dataFileId
  );

  let remotePayload: DriveDataPayload | null = null;
  if (existingDataFileId) {
    try {
      const raw = await downloadJsonFile<Partial<DriveDataPayload>>(
        accessToken,
        existingDataFileId
      );
      if (raw && Array.isArray(raw.notes)) {
        remotePayload = {
          schemaVersion: 1,
          appName: '100Kwhys',
          updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
          categories: Array.isArray(raw.categories) ? raw.categories : [],
          notes: raw.notes.map((n) => normalizeNote(n)),
          deletedNotes: Array.isArray(raw.deletedNotes) ? raw.deletedNotes : [],
        };
      }
    } catch {
      remotePayload = null;
    }
  }

  const [localNotesRaw, localCategories, localDeleted] = await Promise.all([
    getAllNotes(),
    getCategories(),
    getDeletedNotes(),
  ]);

  // If the user's Drive already has synced data, drop untouched local sample notes
  // so opening the app on a brand-new phone never pollutes real Drive data.
  const localNotes = remotePayload
    ? localNotesRaw.filter((n) => !n.isSample)
    : localNotesRaw;

  const mergedDeleted = mergeDeletedRecords(
    localDeleted,
    remotePayload?.deletedNotes || []
  );
  const deletedById = new Map<string, DeletedRecord>();
  for (const rec of mergedDeleted) {
    deletedById.set(rec.id, rec);
  }

  const localMap = new Map<string, Note>();
  for (const n of localNotes) localMap.set(n.id, n);

  const remoteMap = new Map<string, Note>();
  for (const n of remotePayload?.notes || []) remoteMap.set(n.id, n);

  const allIds = new Set<string>([...localMap.keys(), ...remoteMap.keys()]);
  const mergedNotes: Note[] = [];

  for (const id of allIds) {
    const localNote = localMap.get(id);
    const remoteNote = remoteMap.get(id);
    const tombstone = deletedById.get(id);

    let winner: Note | undefined;
    if (localNote && remoteNote) {
      if (localNote.updatedAt >= remoteNote.updatedAt) {
        winner = {
          ...localNote,
          images: mergeImagesMeta(localNote.images, remoteNote.images),
        };
      } else {
        winner = {
          ...remoteNote,
          images: mergeImagesMeta(remoteNote.images, localNote.images),
        };
      }
    } else {
      winner = localNote || remoteNote;
    }

    if (!winner) continue;
    if (tombstone && tombstone.deletedAt >= winner.updatedAt) {
      continue;
    }

    mergedNotes.push(winner);
  }

  mergedNotes.sort((a, b) => b.updatedAt - a.updatedAt);

  // Merge categories preserving order
  const mergedCategories = Array.from(
    new Set([
      ...(remotePayload?.categories || []),
      ...localCategories,
      ...mergedNotes.map((n) => n.category),
    ])
  ).filter(Boolean);
  const finalCategories =
    mergedCategories.length > 0 ? mergedCategories : [...DEFAULT_CATEGORIES];

  // Sync images in Drive images/ folder
  onProgress?.('正在同步圖片資料夾...');
  const driveImageFiles = await listFilesInFolder(accessToken, imagesFolderId);
  const driveFileByName = new Map<string, string>();
  for (const f of driveImageFiles) {
    if (!driveFileByName.has(f.name)) {
      driveFileByName.set(f.name, f.id);
    }
  }

  let uploadedImages = 0;
  let downloadedImages = 0;
  const activeImageIds = new Set<string>();
  const activeDriveImageIds = new Set<string>();

  for (let nIdx = 0; nIdx < mergedNotes.length; nIdx++) {
    const note = mergedNotes[nIdx];
    let noteImagesChanged = false;
    const updatedImages: NoteImage[] = [];

    for (const img of note.images) {
      activeImageIds.add(img.id);
      let nextImg = img;

      // Resolve driveFileId if file already exists in Drive images/ by filename
      if (!nextImg.driveFileId && driveFileByName.has(nextImg.filename)) {
        nextImg = { ...nextImg, driveFileId: driveFileByName.get(nextImg.filename) };
        noteImagesChanged = true;
      }

      const localBlob = await getImageBlob(nextImg.id);

      // Upload local image to Drive if missing on Drive
      if (!nextImg.driveFileId && localBlob) {
        onProgress?.(`正在上傳圖片 (${uploadedImages + 1})...`);
        const newDriveId = await uploadBinaryFile(
          accessToken,
          imagesFolderId,
          nextImg.filename,
          localBlob.blob,
          nextImg.mimeType || localBlob.mimeType
        );
        nextImg = { ...nextImg, driveFileId: newDriveId };
        driveFileByName.set(nextImg.filename, newDriveId);
        noteImagesChanged = true;
        uploadedImages += 1;
      }

      // Download Drive image into local IndexedDB if missing locally
      if (nextImg.driveFileId && !localBlob) {
        onProgress?.(`正在下載雲端圖片 (${downloadedImages + 1})...`);
        try {
          const downloadedBlob = await downloadBinaryFile(accessToken, nextImg.driveFileId);
          await putImageBlob({
            id: nextImg.id,
            blob: downloadedBlob,
            mimeType: downloadedBlob.type || nextImg.mimeType || 'image/webp',
            size: downloadedBlob.size,
            updatedAt: Date.now(),
          });
          registerImageBlobUrl(nextImg.id, downloadedBlob);
          downloadedImages += 1;
        } catch {
          // Keep metadata intact so a later sync can retry
        }
      }

      if (nextImg.driveFileId) {
        activeDriveImageIds.add(nextImg.driveFileId);
      }

      updatedImages.push(nextImg);
    }

    if (noteImagesChanged) {
      mergedNotes[nIdx] = { ...note, images: updatedImages };
    }
  }

  // Move images belonging to deleted notes to Drive Trash (best effort)
  const cleanedDeleted: DeletedRecord[] = [];
  for (const rec of mergedDeleted) {
    if (rec.driveFileIds && rec.driveFileIds.length > 0) {
      for (const fileId of rec.driveFileIds) {
        if (!activeDriveImageIds.has(fileId)) {
          await trashDriveFile(accessToken, fileId);
        }
      }
      cleanedDeleted.push({
        id: rec.id,
        deletedAt: rec.deletedAt,
      });
    } else {
      cleanedDeleted.push(rec);
    }
  }

  // Remove orphaned local image blobs not referenced by any surviving note
  const localStoredIds = await getAllImageIds();
  for (const storedId of localStoredIds) {
    if (!activeImageIds.has(storedId)) {
      await deleteImageBlob(storedId);
      revokeImageObjectUrl(storedId);
    }
  }

  // Save merged state locally first
  await Promise.all([
    replaceAllNotes(mergedNotes),
    saveCategories(finalCategories),
    saveDeletedNotes(cleanedDeleted),
  ]);

  // Upload merged data.json to Google Drive
  onProgress?.('正在寫入 data.json 至 Google 雲端硬碟...');
  const payloadToUpload: DriveDataPayload = {
    schemaVersion: 1,
    appName: '100Kwhys',
    updatedAt: Date.now(),
    categories: finalCategories,
    notes: mergedNotes,
    deletedNotes: cleanedDeleted,
  };

  const savedDataFileId = await uploadJsonFile(
    accessToken,
    folderId,
    DATA_FILENAME,
    payloadToUpload,
    existingDataFileId || undefined
  );

  const nextConfig: DriveSyncConfig = {
    ...config,
    folderName,
    folderId,
    imagesFolderId,
    dataFileId: savedDataFileId,
    lastSyncAt: Date.now(),
    userEmail: userInfo.emailAddress,
    userName: userInfo.displayName,
    userPhoto: userInfo.photoLink,
  };

  await saveDriveConfig(nextConfig);

  return {
    notes: mergedNotes,
    categories: finalCategories,
    deletedNotes: cleanedDeleted,
    config: nextConfig,
    stats: {
      totalNotes: mergedNotes.length,
      uploadedImages,
      downloadedImages,
    },
  };
}
