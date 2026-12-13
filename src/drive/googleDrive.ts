// Direct Google Drive API v3 client using Google Identity Services (OAuth 2.0)
// No third-party backend or database: all files stay inside the user's own Google Drive folder.

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleIdentityApi {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (response: GisTokenResponse) => void;
        error_callback?: (err: { type?: string; message?: string }) => void;
      }) => GisTokenClient;
      revoke: (token: string, done?: () => void) => void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleIdentityApi;
  }
}

export class DriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

export interface DriveUserInfo {
  displayName: string;
  emailAddress: string;
  photoLink?: string;
}

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType?: string;
  trashed?: boolean;
}

let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;

export function getActiveAccessToken(): string | null {
  if (!cachedAccessToken) return null;
  if (Date.now() >= cachedTokenExpiresAt) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = 0;
    return null;
  }
  return cachedAccessToken;
}

export function clearCachedAccessToken(): void {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
}

async function waitForGisLoaded(timeoutMs = 8000): Promise<NonNullable<NonNullable<GoogleIdentityApi['accounts']>['oauth2']>> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const oauth2 = window.google?.accounts?.oauth2;
    if (oauth2 && typeof oauth2.initTokenClient === 'function') {
      return oauth2;
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('無法載入 Google 登入元件（請確認網路連線正常，且瀏覽器未封鎖 accounts.google.com）');
}

export async function requestDriveAccessToken(
  clientId: string,
  prompt: '' | 'consent' | 'select_account' = 'consent'
): Promise<string> {
  const cleanClientId = clientId.trim();
  if (!cleanClientId) {
    throw new Error('請先在設定中填入您的 Google OAuth Client ID');
  }

  const oauth2 = await waitForGisLoaded();

  return new Promise<string>((resolve, reject) => {
    let settled = false;

    const tokenClient = oauth2.initTokenClient({
      client_id: cleanClientId,
      scope: DRIVE_SCOPE,
      callback: (response) => {
        if (settled) return;
        settled = true;

        if (response.error || !response.access_token) {
          reject(
            new Error(
              response.error_description ||
                response.error ||
                'Google 授權未完成，請重試'
            )
          );
          return;
        }

        const expiresInSec = Number(response.expires_in) || 3500;
        cachedAccessToken = response.access_token;
        cachedTokenExpiresAt = Date.now() + Math.max(60, expiresInSec - 90) * 1000;
        resolve(response.access_token);
      },
      error_callback: (err) => {
        if (settled) return;
        settled = true;
        if (err?.type === 'popup_closed') {
          reject(new Error('已取消 Google 登入視窗'));
          return;
        }
        if (err?.type === 'popup_failed_to_open') {
          reject(new Error('瀏覽器封鎖了 Google 登入彈出視窗，請允許彈出視窗後重試'));
          return;
        }
        reject(new Error(err?.message || 'Google 登入發生錯誤'));
      },
    });

    tokenClient.requestAccessToken({ prompt });
  });
}

export async function revokeDriveAccessToken(): Promise<void> {
  const token = cachedAccessToken;
  clearCachedAccessToken();
  if (!token) return;

  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) return;

  await new Promise<void>((resolve) => {
    try {
      oauth2.revoke(token, () => resolve());
    } catch {
      resolve();
    }
  });
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveFetch(url: string, accessToken: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetch(url, {
    ...init,
    headers,
  });

  if (!response.ok) {
    let detail = `Google Drive API 錯誤 (${response.status})`;
    try {
      const errJson = (await response.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) {
        detail = errJson.error.message;
      }
    } catch {
      // ignore non-JSON error body
    }

    if (response.status === 401) {
      clearCachedAccessToken();
    }

    throw new DriveApiError(detail, response.status);
  }

  return response;
}

export async function fetchDriveUser(accessToken: string): Promise<DriveUserInfo> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/about?fields=user(displayName,emailAddress,photoLink)`,
    accessToken
  );
  const data = (await res.json()) as { user?: DriveUserInfo };
  return {
    displayName: data.user?.displayName || 'Google 使用者',
    emailAddress: data.user?.emailAddress || '',
    photoLink: data.user?.photoLink,
  };
}

async function verifyFileNotTrashed(
  accessToken: string,
  fileId: string,
  expectedMimeType?: string
): Promise<boolean> {
  try {
    const res = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,trashed,mimeType`,
      accessToken
    );
    const meta = (await res.json()) as DriveFileSummary;
    if (meta.trashed) return false;
    if (expectedMimeType && meta.mimeType !== expectedMimeType) return false;
    return true;
  } catch (err) {
    if (err instanceof DriveApiError && (err.status === 404 || err.status === 403)) {
      return false;
    }
    throw err;
  }
}

export async function findOrCreateFolder(
  accessToken: string,
  folderName: string,
  parentId?: string,
  cachedId?: string
): Promise<string> {
  const folderMime = 'application/vnd.google-apps.folder';

  if (cachedId) {
    const ok = await verifyFileNotTrashed(accessToken, cachedId, folderMime);
    if (ok) return cachedId;
  }

  const parts = [
    `name = '${escapeDriveQueryValue(folderName)}'`,
    `mimeType = '${folderMime}'`,
    'trashed = false',
  ];
  if (parentId) {
    parts.push(`'${escapeDriveQueryValue(parentId)}' in parents`);
  }

  const q = encodeURIComponent(parts.join(' and '));
  const searchRes = await driveFetch(
    `${DRIVE_API_BASE}/files?q=${q}&spaces=drive&fields=files(id,name)&orderBy=modifiedTime%20desc&pageSize=10`,
    accessToken
  );
  const searchData = (await searchRes.json()) as { files?: DriveFileSummary[] };

  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const metadata: Record<string, unknown> = {
    name: folderName,
    mimeType: folderMime,
  };
  if (parentId) {
    metadata.parents = [parentId];
  }

  const createRes = await driveFetch(`${DRIVE_API_BASE}/files?fields=id`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(metadata),
  });
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function findFileInFolder(
  accessToken: string,
  folderId: string,
  filename: string,
  cachedId?: string
): Promise<string | null> {
  if (cachedId) {
    const ok = await verifyFileNotTrashed(accessToken, cachedId);
    if (ok) return cachedId;
  }

  const q = encodeURIComponent(
    `name = '${escapeDriveQueryValue(filename)}' and '${escapeDriveQueryValue(folderId)}' in parents and trashed = false`
  );
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files?q=${q}&spaces=drive&fields=files(id,name)&orderBy=modifiedTime%20desc&pageSize=5`,
    accessToken
  );
  const data = (await res.json()) as { files?: DriveFileSummary[] };
  return data.files && data.files.length > 0 ? data.files[0].id : null;
}

export async function listFilesInFolder(
  accessToken: string,
  folderId: string
): Promise<DriveFileSummary[]> {
  const allFiles: DriveFileSummary[] = [];
  let pageToken: string | undefined;

  do {
    const q = encodeURIComponent(
      `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false`
    );
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const res = await driveFetch(
      `${DRIVE_API_BASE}/files?q=${q}&spaces=drive&fields=nextPageToken,files(id,name,mimeType)&pageSize=200${tokenParam}`,
      accessToken
    );
    const data = (await res.json()) as {
      files?: DriveFileSummary[];
      nextPageToken?: string;
    };
    if (data.files) {
      allFiles.push(...data.files);
    }
    pageToken = data.nextPageToken;
  } while (pageToken);

  return allFiles;
}

export async function downloadJsonFile<T>(accessToken: string, fileId: string): Promise<T> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );
  return (await res.json()) as T;
}

function buildMultipartRelatedBody(
  metadata: Record<string, unknown>,
  contentBlob: Blob,
  contentType: string
): { body: Blob; boundary: string } {
  const boundary = `100kwhys_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const delimiter = `--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const metadataPart =
    `${delimiter}Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `${delimiter}Content-Type: ${contentType}\r\n\r\n`;

  const body = new Blob([metadataPart, contentBlob, closeDelimiter], {
    type: `multipart/related; boundary=${boundary}`,
  });

  return { body, boundary };
}

export async function uploadJsonFile(
  accessToken: string,
  folderId: string,
  filename: string,
  payload: unknown,
  existingFileId?: string
): Promise<string> {
  const jsonText = JSON.stringify(payload, null, 2);

  if (existingFileId) {
    try {
      const patchRes = await driveFetch(
        `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(existingFileId)}?uploadType=media&fields=id`,
        accessToken,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json; charset=UTF-8' },
          body: jsonText,
        }
      );
      const patched = (await patchRes.json()) as { id: string };
      return patched.id;
    } catch (err) {
      if (!(err instanceof DriveApiError && err.status === 404)) {
        throw err;
      }
      // File no longer exists; fall through to create a new file
    }
  }

  const blob = new Blob([jsonText], { type: 'application/json; charset=UTF-8' });
  const { body, boundary } = buildMultipartRelatedBody(
    {
      name: filename,
      parents: [folderId],
      mimeType: 'application/json',
    },
    blob,
    'application/json; charset=UTF-8'
  );

  const createRes = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function uploadBinaryFile(
  accessToken: string,
  folderId: string,
  filename: string,
  blob: Blob,
  mimeType: string
): Promise<string> {
  const safeMime = mimeType || blob.type || 'application/octet-stream';
  const { body, boundary } = buildMultipartRelatedBody(
    {
      name: filename,
      parents: [folderId],
      mimeType: safeMime,
    },
    blob,
    safeMime
  );

  const res = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  const created = (await res.json()) as { id: string };
  return created.id;
}

export async function downloadBinaryFile(accessToken: string, fileId: string): Promise<Blob> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );
  return res.blob();
}

export async function trashDriveFile(accessToken: string, fileId: string): Promise<void> {
  try {
    await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, accessToken, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ trashed: true }),
    });
  } catch (err) {
    if (err instanceof DriveApiError && err.status === 404) {
      return;
    }
    // Best-effort cleanup should not fail the whole sync
  }
}
