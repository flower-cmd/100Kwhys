import React from 'react';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Folder,
  Hash,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import type { DriveSyncConfig, SyncStatus } from '../types/note';
import { formatShortDate } from '../utils/ids';

export type FilterScope =
  | { type: 'all' }
  | { type: 'solved' }
  | { type: 'pending' }
  | { type: 'category'; category: string };

interface SidebarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  filterScope: FilterScope;
  onFilterChange: (scope: FilterScope) => void;
  selectedTag: string | null;
  onTagToggle: (tag: string) => void;
  categories: string[];
  categoryCounts: Record<string, number>;
  tagCounts: Array<{ tag: string; count: number }>;
  totalCount: number;
  solvedCount: number;
  pendingCount: number;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  syncStatus: SyncStatus;
  syncMessage: string;
  driveConfig: DriveSyncConfig;
  isDriveConnected: boolean;
  onOpenSettings: (tab?: 'drive' | 'categories' | 'backup') => void;
  onTriggerSync: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  searchQuery,
  onSearchChange,
  searchInputRef,
  filterScope,
  onFilterChange,
  selectedTag,
  onTagToggle,
  categories,
  categoryCounts,
  tagCounts,
  totalCount,
  solvedCount,
  pendingCount,
  theme,
  onToggleTheme,
  syncStatus,
  syncMessage,
  driveConfig,
  isDriveConnected,
  onOpenSettings,
  onTriggerSync,
}) => {
  const syncLabel = (() => {
    if (syncStatus === 'syncing') return syncMessage || '同步中...';
    if (syncStatus === 'error') return '同步失敗，點擊檢視';
    if (syncStatus === 'offline') return '離線模式（本機已保存）';
    if (isDriveConnected) {
      return driveConfig.lastSyncAt
        ? `已同步 · ${formatShortDate(driveConfig.lastSyncAt)}`
        : '已連結 Google 雲端硬碟';
    }
    if (driveConfig.userEmail) {
      return driveConfig.lastSyncAt
        ? `上次同步 ${formatShortDate(driveConfig.lastSyncAt)}`
        : '點擊重新授權同步';
    }
    return '連結 Google 雲端硬碟';
  })();

  return (
    <aside className="sidebar" aria-label="側邊導覽">
      <div className="sidebar-brand">
        <div className="brand-title-wrap">
          <div className="brand-mark" aria-hidden="true">
            ?
          </div>
          <div>
            <h1 className="brand-title">十萬個為什麼</h1>
            <p className="brand-subtitle">個人百科與知識庫</p>
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          title={theme === 'dark' ? '切換為淺色模式' : '切換為深色模式'}
          aria-label={theme === 'dark' ? '切換為淺色模式' : '切換為深色模式'}
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>

      <div className="sidebar-search">
        <Search size={16} className="search-icon" aria-hidden="true" />
        <input
          ref={searchInputRef}
          type="search"
          className="search-input"
          placeholder="搜尋問題、內文、標籤..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label="搜尋問題、內文或標籤"
        />
        {searchQuery ? (
          <button
            type="button"
            className="search-clear"
            onClick={() => onSearchChange('')}
            aria-label="清除搜尋"
          >
            <X size={14} />
          </button>
        ) : (
          <kbd className="search-kbd" aria-hidden="true">
            /
          </kbd>
        )}
      </div>

      <nav className="sidebar-scroll">
        <div className="nav-section">
          <button
            type="button"
            className={`nav-item ${filterScope.type === 'all' ? 'active' : ''}`}
            onClick={() => onFilterChange({ type: 'all' })}
          >
            <span className="nav-item-label">
              <BookOpen size={16} />
              全部問題
            </span>
            <span className="nav-count">{totalCount}</span>
          </button>

          <button
            type="button"
            className={`nav-item ${filterScope.type === 'solved' ? 'active' : ''}`}
            onClick={() => onFilterChange({ type: 'solved' })}
          >
            <span className="nav-item-label">
              <CheckCircle2 size={16} />
              已解開
            </span>
            <span className="nav-count">{solvedCount}</span>
          </button>

          <button
            type="button"
            className={`nav-item ${filterScope.type === 'pending' ? 'active' : ''}`}
            onClick={() => onFilterChange({ type: 'pending' })}
          >
            <span className="nav-item-label">
              <Clock size={16} />
              待查清單
            </span>
            <span className={`nav-count ${pendingCount > 0 ? 'nav-count-amber' : ''}`}>
              {pendingCount}
            </span>
          </button>
        </div>

        <div className="nav-section">
          <div className="nav-section-header">
            <span>分類</span>
            <button
              type="button"
              className="text-mini-btn"
              onClick={() => onOpenSettings('categories')}
              title="管理分類"
            >
              管理
            </button>
          </div>

          {categories.map((cat) => {
            const active = filterScope.type === 'category' && filterScope.category === cat;
            return (
              <button
                key={cat}
                type="button"
                className={`nav-item ${active ? 'active' : ''}`}
                onClick={() => onFilterChange({ type: 'category', category: cat })}
              >
                <span className="nav-item-label">
                  <Folder size={15} />
                  {cat}
                </span>
                <span className="nav-count">{categoryCounts[cat] || 0}</span>
              </button>
            );
          })}
        </div>

        {tagCounts.length > 0 && (
          <div className="nav-section">
            <div className="nav-section-header">
              <span>常用標籤</span>
              {selectedTag && (
                <button
                  type="button"
                  className="text-mini-btn"
                  onClick={() => onTagToggle(selectedTag)}
                >
                  清除
                </button>
              )}
            </div>
            <div className="sidebar-tags">
              {tagCounts.slice(0, 24).map(({ tag, count }) => (
                <button
                  key={tag}
                  type="button"
                  className={`tag-pill ${selectedTag === tag ? 'active' : ''}`}
                  onClick={() => onTagToggle(tag)}
                  title={`${count} 篇筆記`}
                >
                  <Hash size={11} />
                  {tag}
                </button>
              ))}
            </div>
          </div>
        )}
      </nav>

      <div className="sidebar-footer">
        <div
          className={`drive-status-card status-${syncStatus}`}
          role="button"
          tabIndex={0}
          onClick={() => onOpenSettings('drive')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenSettings('drive');
            }
          }}
        >
          <div className="drive-status-main">
            <span className={`status-dot dot-${syncStatus}`} aria-hidden="true" />
            <div className="drive-status-text">
              <div className="drive-status-title">
                {syncStatus === 'offline' ? (
                  <CloudOff size={14} />
                ) : (
                  <Cloud size={14} />
                )}
                <span>Google 雲端硬碟</span>
              </div>
              <div className="drive-status-sub" title={syncLabel}>
                {syncLabel}
              </div>
            </div>
          </div>

          <div className="drive-status-actions">
            {isDriveConnected && (
              <button
                type="button"
                className="icon-btn-sm"
                onClick={(e) => {
                  e.stopPropagation();
                  onTriggerSync();
                }}
                disabled={syncStatus === 'syncing'}
                title="立即雙向同步"
                aria-label="立即雙向同步"
              >
                <RefreshCw size={14} className={syncStatus === 'syncing' ? 'spin' : ''} />
              </button>
            )}
            <button
              type="button"
              className="icon-btn-sm"
              onClick={(e) => {
                e.stopPropagation();
                onOpenSettings('drive');
              }}
              title="設定與同步"
              aria-label="開啟設定"
            >
              <Settings size={14} />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
