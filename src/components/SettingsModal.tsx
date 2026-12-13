import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unplug,
  Upload,
  X,
} from 'lucide-react';
import type { DriveSyncConfig, Note, SyncStatus } from '../types/note';
import { DEFAULT_DRIVE_FOLDER_NAME } from '../types/note';
import { formatFullDateTime } from '../utils/ids';
import { exportFullBackup, importFullBackup } from '../db/storage';

export type SettingsTab = 'drive' | 'categories' | 'backup';

interface SettingsModalProps {
  initialTab: SettingsTab;
  onClose: () => void;
  notes: Note[];
  categories: string[];
  categoryCounts: Record<string, number>;
  driveConfig: DriveSyncConfig;
  syncStatus: SyncStatus;
  syncMessage: string;
  syncError: string;
  isDriveConnected: boolean;
  onUpdateDriveConfig: (patch: Partial<DriveSyncConfig>) => Promise<void>;
  onConnectAndSync: () => Promise<void>;
  onManualSync: () => Promise<void>;
  onDisconnectDrive: () => Promise<void>;
  onAddCategory: (name: string) => Promise<void>;
  onRenameCategory: (oldName: string, newName: string) => Promise<void>;
  onDeleteCategory: (name: string) => Promise<void>;
  onDataReloaded: () => Promise<void>;
  onClearSampleNotes: () => Promise<void>;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  initialTab,
  onClose,
  notes,
  categories,
  categoryCounts,
  driveConfig,
  syncStatus,
  syncMessage,
  syncError,
  isDriveConnected,
  onUpdateDriveConfig,
  onConnectAndSync,
  onManualSync,
  onDisconnectDrive,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onDataReloaded,
  onClearSampleNotes,
  onNotify,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [clientIdInput, setClientIdInput] = useState(driveConfig.clientId);
  const [folderNameInput, setFolderNameInput] = useState(
    driveConfig.folderName || DEFAULT_DRIVE_FOLDER_NAME
  );
  const [guideOpen, setGuideOpen] = useState(!driveConfig.clientId);
  const [copiedOrigin, setCopiedOrigin] = useState(false);

  const [newCatInput, setNewCatInput] = useState('');
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [editingCatValue, setEditingCatValue] = useState('');

  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [busyBackup, setBusyBackup] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const sampleCount = notes.filter((n) => n.isSample).length;
  const totalImageCount = notes.reduce((acc, n) => acc + n.images.length, 0);

  const handleSaveDriveFields = async () => {
    const cleanClientId = clientIdInput.trim();
    const cleanFolder = folderNameInput.trim() || DEFAULT_DRIVE_FOLDER_NAME;
    const folderChanged = cleanFolder !== driveConfig.folderName;

    await onUpdateDriveConfig({
      clientId: cleanClientId,
      folderName: cleanFolder,
      ...(folderChanged
        ? { folderId: undefined, imagesFolderId: undefined, dataFileId: undefined }
        : {}),
    });
    onNotify('已儲存 Google 雲端硬碟設定', 'success');
  };

  const handleConnectClick = async () => {
    const cleanClientId = clientIdInput.trim();
    const cleanFolder = folderNameInput.trim() || DEFAULT_DRIVE_FOLDER_NAME;
    const folderChanged = cleanFolder !== driveConfig.folderName;

    await onUpdateDriveConfig({
      clientId: cleanClientId,
      folderName: cleanFolder,
      ...(folderChanged
        ? { folderId: undefined, imagesFolderId: undefined, dataFileId: undefined }
        : {}),
    });
    await onConnectAndSync();
  };

  const handleCopyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(currentOrigin);
      setCopiedOrigin(true);
      setTimeout(() => setCopiedOrigin(false), 1800);
    } catch {
      onNotify('無法自動複製，請手動選取網址', 'error');
    }
  };

  const handleExportBackup = async () => {
    setBusyBackup(true);
    try {
      const payload = await exportFullBackup();
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json; charset=UTF-8' });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const a = document.createElement('a');
      a.href = url;
      a.download = `100kwhys-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify(
        `已匯出備份檔（${payload.notes.length} 則筆記、${Object.keys(payload.embeddedImages).length} 張圖片）`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '匯出備份失敗', 'error');
    } finally {
      setBusyBackup(false);
    }
  };

  const handleImportFile = async (file: File) => {
    setBusyBackup(true);
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const result = await importFullBackup(parsed, importMode);
      await onDataReloaded();
      onNotify(
        `匯入完成：${result.importedNotes} 則筆記、${result.importedImages} 張圖片`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '匯入失敗，請確認檔案格式', 'error');
    } finally {
      setBusyBackup(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="設定與雲端同步"
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">設定與雲端同步</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="關閉設定視窗"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'drive'}
            className={`modal-tab ${tab === 'drive' ? 'active' : ''}`}
            onClick={() => setTab('drive')}
          >
            <Cloud size={15} />
            Google 雲端硬碟
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'categories'}
            className={`modal-tab ${tab === 'categories' ? 'active' : ''}`}
            onClick={() => setTab('categories')}
          >
            <FolderOpen size={15} />
            分類管理
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'backup'}
            className={`modal-tab ${tab === 'backup' ? 'active' : ''}`}
            onClick={() => setTab('backup')}
          >
            <HardDrive size={15} />
            本機備份
          </button>
        </div>

        <div className="modal-body">
          {tab === 'drive' && (
            <div className="settings-stack">
              <div className="privacy-callout">
                <ShieldCheck size={18} className="privacy-icon" />
                <div>
                  <strong>直連你自己的 Google 雲端硬碟（無第三方資料庫）</strong>
                  <p>
                    本 App 僅申請最小權限 <code>drive.file</code>，所有文字會存在你的雲端資料夾
                    <code> {driveConfig.folderName || DEFAULT_DRIVE_FOLDER_NAME}/data.json </code>
                    ，圖片直接存於 <code>images/</code> 子資料夾中。
                  </p>
                </div>
              </div>

              <div className="sync-status-panel">
                <div className="sync-status-info">
                  <div className="sync-account-row">
                    <span className={`status-dot dot-${syncStatus}`} />
                    <strong>
                      {driveConfig.userName
                        ? `${driveConfig.userName}${driveConfig.userEmail ? ` (${driveConfig.userEmail})` : ''}`
                        : '尚未連結 Google 帳號'}
                    </strong>
                  </div>

                  <div className="sync-meta-lines">
                    <span>
                      同步狀態：
                      {syncStatus === 'syncing'
                        ? syncMessage || '同步中...'
                        : isDriveConnected
                          ? '已連線'
                          : driveConfig.userEmail
                            ? '尚未重新授權（本機資料仍正常保存）'
                            : '僅本機儲存（IndexedDB）'}
                    </span>
                    {driveConfig.lastSyncAt && (
                      <span>最後同步：{formatFullDateTime(driveConfig.lastSyncAt)}</span>
                    )}
                    {driveConfig.folderId && (
                      <a
                        href={`https://drive.google.com/drive/folders/${driveConfig.folderId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="drive-folder-link"
                      >
                        在 Google 雲端硬碟開啟「{driveConfig.folderName}」資料夾
                        <ExternalLink size={13} />
                      </a>
                    )}
                  </div>
                </div>

                <div className="sync-panel-buttons">
                  {isDriveConnected ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => void onManualSync()}
                        disabled={syncStatus === 'syncing'}
                      >
                        <RefreshCw
                          size={15}
                          className={syncStatus === 'syncing' ? 'spin' : ''}
                        />
                        {syncStatus === 'syncing' ? '同步中...' : '立即雙向同步'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-subtle"
                        onClick={() => void onDisconnectDrive()}
                        disabled={syncStatus === 'syncing'}
                      >
                        <Unplug size={15} />
                        中斷連結
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void handleConnectClick()}
                      disabled={syncStatus === 'syncing' || !clientIdInput.trim()}
                    >
                      <Cloud size={15} />
                      {syncStatus === 'syncing'
                        ? '連線同步中...'
                        : '連結並同步 Google 雲端硬碟'}
                    </button>
                  )}
                </div>
              </div>

              {syncError && (
                <div className="error-callout" role="alert">
                  <AlertCircle size={16} />
                  <span>{syncError}</span>
                </div>
              )}

              <div className="form-field">
                <label className="field-label" htmlFor="drive-client-id">
                  Google OAuth Client ID（個人免費設定）
                </label>
                <div className="input-with-btn">
                  <input
                    id="drive-client-id"
                    type="text"
                    className="input-control"
                    placeholder="xxxxxxxxxx-xxxxxxxxxxxxxxxx.apps.googleusercontent.com"
                    value={clientIdInput}
                    onChange={(e) => setClientIdInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-subtle"
                    onClick={() => void handleSaveDriveFields()}
                  >
                    儲存設定
                  </button>
                </div>
              </div>

              <div className="form-field">
                <label className="field-label" htmlFor="drive-folder-name">
                  Google 雲端硬碟資料夾名稱
                </label>
                <input
                  id="drive-folder-name"
                  type="text"
                  className="input-control"
                  value={folderNameInput}
                  onChange={(e) => setFolderNameInput(e.target.value)}
                  placeholder={DEFAULT_DRIVE_FOLDER_NAME}
                />
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={driveConfig.autoSync}
                  onChange={(e) =>
                    void onUpdateDriveConfig({ autoSync: e.target.checked })
                  }
                />
                <span>已連線時，新增或編輯筆記後自動背景同步至 Google 雲端硬碟</span>
              </label>

              {/* Expandable 5-minute OAuth Setup Guide */}
              <div className="guide-box">
                <button
                  type="button"
                  className="guide-toggle"
                  onClick={() => setGuideOpen((v) => !v)}
                  aria-expanded={guideOpen}
                >
                  <span>第一次設定：5 分鐘免費取得個人 Google OAuth Client ID 教學</span>
                  {guideOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>

                {guideOpen && (
                  <div className="guide-content">
                    <ol className="guide-steps">
                      <li>
                        前往{' '}
                        <a
                          href="https://console.cloud.google.com/"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Google Cloud Console
                        </a>{' '}
                        建立一個免費專案（例如命名為 <code>100Kwhys</code>）。
                      </li>
                      <li>
                        在「API 和服務 → 程式庫」搜尋並啟用 <strong>Google Drive API</strong>。
                      </li>
                      <li>
                        前往「Google Auth Platform / OAuth 同意畫面」，對象選「外部（External）」，並在
                        <strong> 測試使用者（Test users）</strong>加入您自己的 Gmail 帳號（完全免費、不需送審）。
                      </li>
                      <li>
                        前往「憑證 → 建立憑證 → OAuth 用戶端 ID」，應用程式類型選{' '}
                        <strong>網頁應用程式</strong>，並在「已授權的 JavaScript 來源」新增目前網址：
                        <div className="origin-copy-box">
                          <code>{currentOrigin}</code>
                          <button
                            type="button"
                            className="btn btn-subtle btn-sm"
                            onClick={() => void handleCopyOrigin()}
                          >
                            {copiedOrigin ? <Check size={13} /> : <Copy size={13} />}
                            {copiedOrigin ? '已複製' : '複製網址'}
                          </button>
                        </div>
                        <span className="guide-note">
                          （日後若部署到 GitHub Pages，再把該網址如{' '}
                          <code>https://你的帳號.github.io</code> 一併加進去即可，手機和電腦都能用同一組 Client ID！）
                        </span>
                      </li>
                      <li>
                        複製產生的 <strong>用戶端 ID</strong> 貼到上方欄位，點「連結並同步 Google 雲端硬碟」就完成囉！
                      </li>
                    </ol>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'categories' && (
            <div className="settings-stack">
              <div className="add-cat-bar">
                <input
                  type="text"
                  className="input-control"
                  placeholder="輸入新分類名稱，例如：冷知識、醫學健康..."
                  value={newCatInput}
                  onChange={(e) => setNewCatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newCatInput.trim()) {
                      e.preventDefault();
                      void onAddCategory(newCatInput.trim()).then(() => setNewCatInput(''));
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!newCatInput.trim()}
                  onClick={() =>
                    void onAddCategory(newCatInput.trim()).then(() => setNewCatInput(''))
                  }
                >
                  <Plus size={15} />
                  新增
                </button>
              </div>

              <ul className="cat-manage-list">
                {categories.map((cat) => {
                  const count = categoryCounts[cat] || 0;
                  const isEditing = editingCat === cat;

                  return (
                    <li key={cat} className="cat-manage-row">
                      {isEditing ? (
                        <div className="cat-edit-inline">
                          <input
                            type="text"
                            className="input-control input-sm"
                            value={editingCatValue}
                            onChange={(e) => setEditingCatValue(e.target.value)}
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void onRenameCategory(cat, editingCatValue).then(() =>
                                  setEditingCat(null)
                                );
                              } else if (e.key === 'Escape') {
                                setEditingCat(null);
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() =>
                              void onRenameCategory(cat, editingCatValue).then(() =>
                                setEditingCat(null)
                              )
                            }
                          >
                            確定
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setEditingCat(null)}
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="cat-manage-name">
                            <span>{cat}</span>
                            <span className="cat-manage-count">{count} 則筆記</span>
                          </div>
                          <div className="cat-manage-actions">
                            <button
                              type="button"
                              className="icon-btn-sm"
                              onClick={() => {
                                setEditingCat(cat);
                                setEditingCatValue(cat);
                              }}
                              title="重新命名分類"
                              aria-label={`重新命名分類 ${cat}`}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn-sm icon-btn-danger"
                              disabled={categories.length <= 1}
                              onClick={() => void onDeleteCategory(cat)}
                              title={
                                categories.length <= 1
                                  ? '至少需保留一個分類'
                                  : count > 0
                                    ? `刪除分類（原有 ${count} 則筆記將移至第一個分類）`
                                    : '刪除分類'
                              }
                              aria-label={`刪除分類 ${cat}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {tab === 'backup' && (
            <div className="settings-stack">
              <div className="stats-strip">
                <div className="stat-box">
                  <span className="stat-num">{notes.length}</span>
                  <span className="stat-label">筆記總數</span>
                </div>
                <div className="stat-box">
                  <span className="stat-num">
                    {notes.filter((n) => n.status === 'pending').length}
                  </span>
                  <span className="stat-label">待查清單</span>
                </div>
                <div className="stat-box">
                  <span className="stat-num">{totalImageCount}</span>
                  <span className="stat-label">已儲存圖片</span>
                </div>
              </div>

              <div className="backup-card">
                <div>
                  <h3>匯出本機完整備份（JSON）</h3>
                  <p>
                    將所有筆記文字、分類、標籤與已壓縮圖片打包成單一 JSON 檔下載到本機保存。
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleExportBackup()}
                  disabled={busyBackup}
                >
                  <Download size={15} />
                  匯出備份檔
                </button>
              </div>

              <div className="backup-card">
                <div>
                  <h3>從備份檔還原／匯入</h3>
                  <p>支援匯入本 App 匯出的 JSON 備份檔，或直接匯入雲端硬碟裡的 data.json。</p>
                  <div className="import-mode-row">
                    <label className="radio-label">
                      <input
                        type="radio"
                        name="importMode"
                        checked={importMode === 'merge'}
                        onChange={() => setImportMode('merge')}
                      />
                      合併匯入（保留現有筆記）
                    </label>
                    <label className="radio-label">
                      <input
                        type="radio"
                        name="importMode"
                        checked={importMode === 'replace'}
                        onChange={() => setImportMode('replace')}
                      />
                      完整覆蓋（取代現有資料）
                    </label>
                  </div>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="visually-hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleImportFile(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="btn btn-subtle"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={busyBackup}
                >
                  <Upload size={15} />
                  選擇 JSON 檔
                </button>
              </div>

              {sampleCount > 0 && (
                <div className="backup-card">
                  <div>
                    <h3>移除預設範例筆記（{sampleCount} 則）</h3>
                    <p>
                      系統初次開啟時預載了 {sampleCount} 則範例筆記供您體驗介面，可隨時一鍵清除。
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-subtle"
                    onClick={() => void onClearSampleNotes()}
                  >
                    <Trash2 size={15} />
                    清除範例
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
