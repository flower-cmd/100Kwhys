import React from 'react';
import {
  Cloud,
  CloudOff,
  Hash,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import type { SyncStatus } from '../types/note';
import type { FilterScope } from './Sidebar';

interface MobileNavProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  filterScope: FilterScope;
  onFilterChange: (scope: FilterScope) => void;
  selectedTag: string | null;
  onClearTag: () => void;
  categories: string[];
  pendingCount: number;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  syncStatus: SyncStatus;
  isDriveConnected: boolean;
  onOpenSettings: (tab?: 'drive' | 'categories' | 'backup') => void;
  onTriggerSync: () => void;
}

export const MobileNav: React.FC<MobileNavProps> = ({
  searchQuery,
  onSearchChange,
  filterScope,
  onFilterChange,
  selectedTag,
  onClearTag,
  categories,
  pendingCount,
  theme,
  onToggleTheme,
  syncStatus,
  isDriveConnected,
  onOpenSettings,
  onTriggerSync,
}) => {
  return (
    <header className="mobile-header">
      <div className="mobile-top-row">
        <div className="brand-title-wrap">
          <div className="brand-mark brand-mark-sm" aria-hidden="true">
            ?
          </div>
          <span className="mobile-brand-title">十萬個為什麼</span>
        </div>

        <div className="mobile-actions">
          {isDriveConnected ? (
            <button
              type="button"
              className={`icon-btn sync-pill-btn status-${syncStatus}`}
              onClick={onTriggerSync}
              disabled={syncStatus === 'syncing'}
              aria-label="立即同步 Google 雲端硬碟"
              title="立即同步"
            >
              <RefreshCw size={17} className={syncStatus === 'syncing' ? 'spin' : ''} />
            </button>
          ) : (
            <button
              type="button"
              className="icon-btn"
              onClick={() => onOpenSettings('drive')}
              aria-label="Google 雲端硬碟同步設定"
              title="Google 雲端硬碟同步"
            >
              {syncStatus === 'offline' ? <CloudOff size={18} /> : <Cloud size={18} />}
            </button>
          )}

          <button
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? '切換為淺色模式' : '切換為深色模式'}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => onOpenSettings('drive')}
            aria-label="設定"
          >
            <Settings size={18} />
          </button>
        </div>
      </div>

      <div className="mobile-search-wrap">
        <Search size={16} className="search-icon" aria-hidden="true" />
        <input
          type="search"
          className="search-input"
          placeholder="搜尋問題、內文或標籤..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label="搜尋問題、內文或標籤"
        />
        {searchQuery && (
          <button
            type="button"
            className="search-clear"
            onClick={() => onSearchChange('')}
            aria-label="清除搜尋"
          >
            <X size={14} />
          </button>
        )}
      </div>

      <div className="mobile-pills" role="tablist" aria-label="篩選分類">
        <button
          type="button"
          className={`filter-pill ${filterScope.type === 'all' ? 'active' : ''}`}
          onClick={() => onFilterChange({ type: 'all' })}
        >
          全部
        </button>
        <button
          type="button"
          className={`filter-pill ${filterScope.type === 'pending' ? 'active' : ''}`}
          onClick={() => onFilterChange({ type: 'pending' })}
        >
          待查{pendingCount > 0 ? ` (${pendingCount})` : ''}
        </button>
        <button
          type="button"
          className={`filter-pill ${filterScope.type === 'solved' ? 'active' : ''}`}
          onClick={() => onFilterChange({ type: 'solved' })}
        >
          已解開
        </button>
        <span className="pill-divider" aria-hidden="true" />
        {categories.map((cat) => {
          const active = filterScope.type === 'category' && filterScope.category === cat;
          return (
            <button
              key={cat}
              type="button"
              className={`filter-pill ${active ? 'active' : ''}`}
              onClick={() => onFilterChange({ type: 'category', category: cat })}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {selectedTag && (
        <div className="mobile-active-tag">
          <span className="active-tag-chip">
            <Hash size={12} />
            {selectedTag}
            <button type="button" onClick={onClearTag} aria-label="取消標籤篩選">
              <X size={12} />
            </button>
          </span>
        </div>
      )}
    </header>
  );
};
