export type NoteStatus = 'solved' | 'pending';

export interface NoteImage {
  id: string;
  filename: string;
  caption: string;
  mimeType: string;
  size: number;
  width?: number;
  height?: number;
  driveFileId?: string;
  createdAt: number;
}

export interface NoteSource {
  url: string;
  label?: string;
}

export interface Note {
  id: string;
  parentId?: string; // 所屬上層主題 ID（省略則為頂層主題）
  title: string;
  category: string;
  tags: string[];
  status: NoteStatus;
  content: string;
  images: NoteImage[];
  sources: NoteSource[];
  createdAt: number;
  updatedAt: number;
  isSample?: boolean;
}

export interface DeletedRecord {
  id: string;
  deletedAt: number;
  imageIds?: string[];
  driveFileIds?: string[];
}

export interface StoredImage {
  id: string;
  blob: Blob;
  mimeType: string;
  size: number;
  updatedAt: number;
}

export interface DriveSyncConfig {
  clientId: string;
  folderName: string;
  autoSync: boolean;
  folderId?: string;
  imagesFolderId?: string;
  dataFileId?: string;
  lastSyncAt?: number;
  userEmail?: string;
  userName?: string;
  userPhoto?: string;
}

export type SyncStatus =
  | 'disconnected'
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'error'
  | 'offline';

export interface DriveDataPayload {
  schemaVersion: 1;
  appName: '100Kwhys';
  updatedAt: number;
  categories: string[];
  notes: Note[];
  deletedNotes: DeletedRecord[];
}

export interface BackupPayload {
  schemaVersion: 1;
  appName: '100Kwhys';
  exportedAt: number;
  categories: string[];
  notes: Note[];
  embeddedImages: Record<
    string,
    {
      mimeType: string;
      dataUrl: string;
    }
  >;
}

export const DEFAULT_CATEGORIES: string[] = [
  '自然科學',
  '哲學生死',
  '西方神話',
  '日本怪談',
  '歷史故事',
];

export const DEFAULT_DRIVE_FOLDER_NAME = '十萬個為什麼';
