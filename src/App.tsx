import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import type {
  DeletedRecord,
  DriveSyncConfig,
  Note,
  SyncStatus,
} from './types/note';
import { DEFAULT_CATEGORIES, DEFAULT_DRIVE_FOLDER_NAME } from './types/note';
import {
  deleteImageBlob,
  deleteNoteFromStore,
  getAllNotes,
  getCategories,
  getDeletedNotes,
  initializeStorage,
  putNote,
  replaceAllNotes,
  saveCategories,
  saveDeletedNotes,
  saveDriveConfig,
} from './db/storage';
import {
  clearCachedAccessToken,
  DriveApiError,
  getActiveAccessToken,
  requestDriveAccessToken,
  revokeDriveAccessToken,
} from './drive/googleDrive';
import { syncWithGoogleDrive } from './drive/syncEngine';
import { matchesNoteQuery, scoreNoteRelevance, tokenizeQuery } from './utils/search';
import { generateNoteId } from './utils/ids';
import { revokeImageObjectUrl } from './utils/imageUrlCache';
import { Sidebar, type FilterScope } from './components/Sidebar';
import { MobileNav } from './components/MobileNav';
import { NoteList, type SortMode } from './components/NoteList';
import { NoteReader } from './components/NoteReader';
import { NoteEditor } from './components/NoteEditor';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';

type ViewMode = 'list' | 'read' | 'edit';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

const THEME_STORAGE_KEY = '100kwhys_theme';

export const App: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState<Note[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [deletedNotes, setDeletedNotes] = useState<DeletedRecord[]>([]);
  const [driveConfig, setDriveConfig] = useState<DriveSyncConfig>({
    clientId: '',
    folderName: DEFAULT_DRIVE_FOLDER_NAME,
    autoSync: true,
  });

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
      if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
    } catch {
      // ignore
    }
    return 'light';
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [filterScope, setFilterScope] = useState<FilterScope>({ type: 'all' });
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>('updated');

  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [newSubtopicParentId, setNewSubtopicParentId] = useState<string | undefined>(undefined);
  const [newSubtopicDraftTitle, setNewSubtopicDraftTitle] = useState<string | undefined>(undefined);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('drive');

  const [isDriveConnected, setIsDriveConnected] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'disconnected'
  );
  const [syncMessage, setSyncMessage] = useState('');
  const [syncError, setSyncError] = useState('');

  const [toast, setToast] = useState<ToastMessage | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const syncInFlightRef = useRef(false);
  const pendingAutoSyncRef = useRef(false);
  const autoSyncTimerRef = useRef<number | null>(null);
  const driveConfigRef = useRef(driveConfig);
  driveConfigRef.current = driveConfig;

  const notify = useCallback(
    (text: string, tone: 'info' | 'success' | 'error' = 'info') => {
      const id = Date.now();
      setToast({ id, text, tone });
      window.setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
      }, 3600);
    },
    []
  );

  // Apply theme attribute
  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Load IndexedDB state on startup
  useEffect(() => {
    initializeStorage()
      .then((initial) => {
        setNotes(initial.notes);
        setCategories(initial.categories);
        setDeletedNotes(initial.deletedNotes);
        setDriveConfig(initial.driveConfig);
      })
      .catch((err) => {
        notify(
          err instanceof Error ? `本機資料庫載入失敗：${err.message}` : '本機資料庫載入失敗',
          'error'
        );
      })
      .finally(() => setLoading(false));
  }, [notify]);

  // Monitor browser online/offline state
  useEffect(() => {
    const handleOffline = () => setSyncStatus('offline');
    const handleOnline = () => {
      setSyncStatus((prev) =>
        prev === 'offline' ? (isDriveConnected ? 'synced' : 'disconnected') : prev
      );
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [isDriveConnected]);

  // Keyboard shortcuts: '/' focuses search, Escape closes modal / goes back
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === '/' && !isEditable && !settingsOpen && viewMode !== 'edit') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        if (settingsOpen) {
          setSettingsOpen(false);
        } else if (viewMode === 'read') {
          setViewMode('list');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, viewMode]);

  const executeSync = useCallback(
    async (interactive: boolean) => {
      if (!navigator.onLine) {
        setSyncStatus('offline');
        if (interactive) {
          notify('目前處於離線狀態，變更已保存在本機，待恢復網路後即可同步', 'info');
        }
        return;
      }

      const cfg = driveConfigRef.current;
      if (!cfg.clientId.trim()) {
        if (interactive) {
          setSettingsTab('drive');
          setSettingsOpen(true);
          notify('請先填入您的 Google OAuth Client ID', 'error');
        }
        return;
      }

      if (syncInFlightRef.current) {
        pendingAutoSyncRef.current = true;
        return;
      }

      syncInFlightRef.current = true;
      setSyncStatus('syncing');
      setSyncError('');
      setSyncMessage('準備同步...');

      try {
        let token = getActiveAccessToken();
        if (!token) {
          if (!interactive) {
            setIsDriveConnected(false);
            setSyncStatus('disconnected');
            setSyncMessage('');
            return;
          }
          setSyncMessage('等待 Google 授權...');
          try {
            // Try silent refresh first if user previously signed in
            token = cfg.userEmail
              ? await requestDriveAccessToken(cfg.clientId, '')
              : await requestDriveAccessToken(cfg.clientId, 'consent');
          } catch {
            token = await requestDriveAccessToken(cfg.clientId, 'consent');
          }
        }

        setIsDriveConnected(true);
        const result = await syncWithGoogleDrive(token, cfg, (msg) =>
          setSyncMessage(msg)
        );

        setNotes(result.notes);
        setCategories(result.categories);
        setDeletedNotes(result.deletedNotes);
        setDriveConfig(result.config);
        setSyncStatus('synced');
        setSyncMessage('');

        if (interactive) {
          const imgSummary =
            result.stats.uploadedImages > 0 || result.stats.downloadedImages > 0
              ? `（上傳 ${result.stats.uploadedImages} 張、下載 ${result.stats.downloadedImages} 張圖片）`
              : '';
          notify(
            `Google 雲端硬碟同步完成，共 ${result.stats.totalNotes} 則筆記${imgSummary}`,
            'success'
          );
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Google 雲端硬碟同步發生錯誤';

        if (err instanceof DriveApiError && err.status === 401) {
          clearCachedAccessToken();
          setIsDriveConnected(false);
          setSyncStatus('disconnected');
          setSyncError('Google 授權已過期，請點擊「連結並同步」重新授權');
        } else {
          setSyncStatus('error');
          setSyncError(message);
        }

        if (interactive) {
          notify(message, 'error');
        }
      } finally {
        syncInFlightRef.current = false;
        setSyncMessage('');

        if (pendingAutoSyncRef.current) {
          pendingAutoSyncRef.current = false;
          if (driveConfigRef.current.autoSync && getActiveAccessToken()) {
            void executeSync(false);
          }
        }
      }
    },
    [notify]
  );

  const scheduleAutoSync = useCallback(() => {
    if (!driveConfigRef.current.autoSync) return;
    if (!getActiveAccessToken()) return;
    if (!navigator.onLine) return;

    if (autoSyncTimerRef.current !== null) {
      window.clearTimeout(autoSyncTimerRef.current);
    }
    autoSyncTimerRef.current = window.setTimeout(() => {
      autoSyncTimerRef.current = null;
      void executeSync(false);
    }, 1800);
  }, [executeSync]);

  useEffect(() => {
    return () => {
      if (autoSyncTimerRef.current !== null) {
        window.clearTimeout(autoSyncTimerRef.current);
      }
    };
  }, []);

  const handleUpdateDriveConfig = useCallback(async (patch: Partial<DriveSyncConfig>) => {
    const next = { ...driveConfigRef.current, ...patch };
    driveConfigRef.current = next;
    setDriveConfig(next);
    await saveDriveConfig(next);
  }, []);

  const handleDisconnectDrive = useCallback(async () => {
    await revokeDriveAccessToken();
    setIsDriveConnected(false);
    setSyncStatus('disconnected');
    setSyncError('');
    setSyncMessage('');
    await handleUpdateDriveConfig({
      userEmail: undefined,
      userName: undefined,
      userPhoto: undefined,
    });
    notify('已中斷 Google 雲端硬碟連線（本機資料皆安全保留）', 'info');
  }, [handleUpdateDriveConfig, notify]);

  const handleAddCategory = useCallback(
    async (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      if (categories.includes(clean)) {
        notify(`分類「${clean}」已經存在`, 'info');
        return;
      }
      const next = [...categories, clean];
      setCategories(next);
      await saveCategories(next);
      scheduleAutoSync();
      notify(`已新增分類「${clean}」`, 'success');
    },
    [categories, notify, scheduleAutoSync]
  );

  const handleRenameCategory = useCallback(
    async (oldName: string, newName: string) => {
      const clean = newName.trim();
      if (!clean || clean === oldName) return;
      if (categories.includes(clean)) {
        notify(`分類「${clean}」已經存在`, 'error');
        return;
      }

      const nextCategories = categories.map((c) => (c === oldName ? clean : c));
      const now = Date.now();
      const nextNotes = notes.map((n) =>
        n.category === oldName ? { ...n, category: clean, updatedAt: now } : n
      );

      setCategories(nextCategories);
      setNotes(nextNotes);
      if (filterScope.type === 'category' && filterScope.category === oldName) {
        setFilterScope({ type: 'category', category: clean });
      }

      await Promise.all([saveCategories(nextCategories), replaceAllNotes(nextNotes)]);
      scheduleAutoSync();
      notify(`已將分類「${oldName}」更名為「${clean}」`, 'success');
    },
    [categories, filterScope, notes, notify, scheduleAutoSync]
  );

  const handleDeleteCategory = useCallback(
    async (name: string) => {
      if (categories.length <= 1) return;
      const nextCategories = categories.filter((c) => c !== name);
      const fallback = nextCategories[0];
      const now = Date.now();

      const nextNotes = notes.map((n) =>
        n.category === name ? { ...n, category: fallback, updatedAt: now } : n
      );

      setCategories(nextCategories);
      setNotes(nextNotes);
      if (filterScope.type === 'category' && filterScope.category === name) {
        setFilterScope({ type: 'all' });
      }

      await Promise.all([saveCategories(nextCategories), replaceAllNotes(nextNotes)]);
      scheduleAutoSync();
      notify(`已刪除分類「${name}」`, 'info');
    },
    [categories, filterScope, notes, notify, scheduleAutoSync]
  );

  const handleSaveNote = useCallback(
    async (savedNote: Note, removedDriveFileIds: string[]) => {
      await putNote(savedNote);
      setNotes((prev) => {
        const exists = prev.some((n) => n.id === savedNote.id);
        const updated = exists
          ? prev.map((n) => (n.id === savedNote.id ? savedNote : n))
          : [savedNote, ...prev];
        return updated.sort((a, b) => b.updatedAt - a.updatedAt);
      });

      if (!categories.includes(savedNote.category)) {
        const nextCats = [...categories, savedNote.category];
        setCategories(nextCats);
        await saveCategories(nextCats);
      }

      if (removedDriveFileIds.length > 0) {
        const orphanRecord: DeletedRecord = {
          id: `removed_imgs_${Date.now()}`,
          deletedAt: Date.now(),
          driveFileIds: removedDriveFileIds,
        };
        const nextDeleted = [...deletedNotes, orphanRecord];
        setDeletedNotes(nextDeleted);
        await saveDeletedNotes(nextDeleted);
      }

      setActiveNoteId(savedNote.id);
      setEditingNote(null);
      setNewSubtopicParentId(undefined);
      setNewSubtopicDraftTitle(undefined);
      setViewMode('read');
      notify('已儲存筆記', 'success');
      scheduleAutoSync();
    },
    [categories, deletedNotes, notify, scheduleAutoSync]
  );

  const handleQuickAddPending = useCallback(
    async (title: string, category: string) => {
      const now = Date.now();
      const note: Note = {
        id: generateNoteId(),
        title,
        category: category || categories[0] || DEFAULT_CATEGORIES[0],
        tags: [],
        status: 'pending',
        content: '',
        images: [],
        sources: [],
        createdAt: now,
        updatedAt: now,
      };
      await putNote(note);
      setNotes((prev) => [note, ...prev]);
      notify('已加入待查清單', 'success');
      scheduleAutoSync();
    },
    [categories, notify, scheduleAutoSync]
  );

  const handleQuickAddSubtopic = useCallback(
    async (parentNote: Note, title: string) => {
      const now = Date.now();
      const subNote: Note = {
        id: generateNoteId(),
        parentId: parentNote.id,
        title,
        category: parentNote.category || categories[0] || DEFAULT_CATEGORIES[0],
        tags: [],
        status: 'pending',
        content: '',
        images: [],
        sources: [],
        createdAt: now,
        updatedAt: now,
      };
      await putNote(subNote);
      setNotes((prev) => [subNote, ...prev]);
      notify(`已在「${parentNote.title}」下新增副主題`, 'success');
      scheduleAutoSync();
    },
    [categories, notify, scheduleAutoSync]
  );

  const handleToggleStatus = useCallback(
    async (note: Note) => {
      const nextStatus = note.status === 'pending' ? 'solved' : 'pending';
      const updated: Note = {
        ...note,
        status: nextStatus,
        updatedAt: Date.now(),
        isSample: undefined,
      };
      await putNote(updated);
      setNotes((prev) =>
        prev
          .map((n) => (n.id === updated.id ? updated : n))
          .sort((a, b) => b.updatedAt - a.updatedAt)
      );
      notify(
        nextStatus === 'solved' ? '已標記為「已解開」' : '已移回「待查清單」',
        'success'
      );
      scheduleAutoSync();
    },
    [notify, scheduleAutoSync]
  );

  const handleDeleteNote = useCallback(
    async (note: Note) => {
      const now = Date.now();
      // Safely promote direct sub-topics up one level so deleting a parent never loses them
      const childrenToPromote = notes.filter((n) => n.parentId === note.id);
      const remainingNotes = notes
        .filter((n) => n.id !== note.id)
        .map((n) =>
          n.parentId === note.id
            ? { ...n, parentId: note.parentId, updatedAt: now }
            : n
        );

      if (childrenToPromote.length > 0) {
        await replaceAllNotes(remainingNotes);
      } else {
        await deleteNoteFromStore(note.id);
      }

      const driveFileIds: string[] = [];
      const imageIds: string[] = [];

      for (const img of note.images) {
        imageIds.push(img.id);
        if (img.driveFileId) driveFileIds.push(img.driveFileId);
        await deleteImageBlob(img.id);
        revokeImageObjectUrl(img.id);
      }

      const nextDeleted: DeletedRecord[] = [
        ...deletedNotes.filter((d) => d.id !== note.id),
        {
          id: note.id,
          deletedAt: now,
          imageIds: imageIds.length > 0 ? imageIds : undefined,
          driveFileIds: driveFileIds.length > 0 ? driveFileIds : undefined,
        },
      ];

      setDeletedNotes(nextDeleted);
      await saveDeletedNotes(nextDeleted);
      setNotes(remainingNotes);
      setActiveNoteId(null);
      setViewMode('list');
      notify(
        childrenToPromote.length > 0
          ? `已刪除筆記（${childrenToPromote.length} 個副主題已保留並移至上一層）`
          : '已刪除筆記',
        'info'
      );
      scheduleAutoSync();
    },
    [deletedNotes, notes, notify, scheduleAutoSync]
  );

  const handleClearSampleNotes = useCallback(async () => {
    const samples = notes.filter((n) => n.isSample);
    if (samples.length === 0) return;

    const remaining = notes.filter((n) => !n.isSample);
    const now = Date.now();
    const newTombstones: DeletedRecord[] = samples.map((s) => ({
      id: s.id,
      deletedAt: now,
    }));

    const nextDeleted = [...deletedNotes, ...newTombstones];
    await Promise.all([replaceAllNotes(remaining), saveDeletedNotes(nextDeleted)]);
    setNotes(remaining);
    setDeletedNotes(nextDeleted);
    if (activeNoteId && samples.some((s) => s.id === activeNoteId)) {
      setActiveNoteId(null);
      setViewMode('list');
    }
    notify(`已移除 ${samples.length} 則範例筆記`, 'info');
    scheduleAutoSync();
  }, [activeNoteId, deletedNotes, notes, notify, scheduleAutoSync]);

  const handleDataReloaded = useCallback(async () => {
    const [freshNotes, freshCats, freshDeleted] = await Promise.all([
      getAllNotes(),
      getCategories(),
      getDeletedNotes(),
    ]);
    setNotes(freshNotes);
    setCategories(freshCats);
    setDeletedNotes(freshDeleted);
    setActiveNoteId(null);
    setViewMode('list');
    scheduleAutoSync();
  }, [scheduleAutoSync]);

  // Derived stats
  const { categoryCounts, tagCounts, solvedCount, pendingCount } = useMemo(() => {
    const catMap: Record<string, number> = {};
    const tagMap = new Map<string, number>();
    let solved = 0;
    let pending = 0;

    for (const note of notes) {
      catMap[note.category] = (catMap[note.category] || 0) + 1;
      if (note.status === 'pending') pending += 1;
      else solved += 1;
      for (const tag of note.tags) {
        tagMap.set(tag, (tagMap.get(tag) || 0) + 1);
      }
    }

    const sortedTags = Array.from(tagMap.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-Hant'));

    return {
      categoryCounts: catMap,
      tagCounts: sortedTags,
      solvedCount: solved,
      pendingCount: pending,
    };
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const tokens = tokenizeQuery(searchQuery);

    const list = notes.filter((note) => {
      if (filterScope.type === 'solved' && note.status !== 'solved') return false;
      if (filterScope.type === 'pending' && note.status !== 'pending') return false;
      if (filterScope.type === 'category' && note.category !== filterScope.category) {
        return false;
      }
      if (selectedTag && !note.tags.includes(selectedTag)) return false;
      if (!matchesNoteQuery(note, tokens)) return false;
      return true;
    });

    return list.sort((a, b) => {
      if (tokens.length > 0) {
        const diff = scoreNoteRelevance(b, tokens) - scoreNoteRelevance(a, tokens);
        if (diff !== 0) return diff;
      }
      if (sortMode === 'created') return b.createdAt - a.createdAt;
      if (sortMode === 'title') return a.title.localeCompare(b.title, 'zh-Hant');
      return b.updatedAt - a.updatedAt;
    });
  }, [filterScope, notes, searchQuery, selectedTag, sortMode]);

  const activeNote = useMemo(
    () => (activeNoteId ? notes.find((n) => n.id === activeNoteId) ?? null : null),
    [activeNoteId, notes]
  );

  const openCreateEditor = () => {
    setEditingNote(null);
    setNewSubtopicParentId(undefined);
    setNewSubtopicDraftTitle(undefined);
    setViewMode('edit');
  };

  const openCreateSubtopicInEditor = (parentNote: Note, draftTitle?: string) => {
    setEditingNote(null);
    setNewSubtopicParentId(parentNote.id);
    setNewSubtopicDraftTitle(draftTitle || undefined);
    setViewMode('edit');
  };

  const openEditForActive = () => {
    if (!activeNote) return;
    setEditingNote(activeNote);
    setNewSubtopicParentId(undefined);
    setNewSubtopicDraftTitle(undefined);
    setViewMode('edit');
  };

  const openSettings = (tab: SettingsTab = 'drive') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  const handleFilterChange = (scope: FilterScope) => {
    setFilterScope(scope);
    if (viewMode !== 'list') {
      setViewMode('list');
    }
  };

  const handleTagToggle = (tag: string) => {
    setSelectedTag((prev) => (prev === tag ? null : tag));
    if (viewMode !== 'list') {
      setViewMode('list');
    }
  };

  const defaultEditorCategory = (() => {
    if (newSubtopicParentId) {
      const parent = notes.find((n) => n.id === newSubtopicParentId);
      if (parent?.category) return parent.category;
    }
    return filterScope.type === 'category'
      ? filterScope.category
      : categories[0] || DEFAULT_CATEGORIES[0];
  })();

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="brand-mark">?</div>
        <p>正在載入十萬個為什麼...</p>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <Sidebar
        searchQuery={searchQuery}
        onSearchChange={(q) => {
          setSearchQuery(q);
          if (viewMode !== 'list') setViewMode('list');
        }}
        searchInputRef={searchInputRef}
        filterScope={filterScope}
        onFilterChange={handleFilterChange}
        selectedTag={selectedTag}
        onTagToggle={handleTagToggle}
        categories={categories}
        categoryCounts={categoryCounts}
        tagCounts={tagCounts}
        totalCount={notes.length}
        solvedCount={solvedCount}
        pendingCount={pendingCount}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        syncStatus={syncStatus}
        syncMessage={syncMessage}
        driveConfig={driveConfig}
        isDriveConnected={isDriveConnected}
        onOpenSettings={openSettings}
        onTriggerSync={() => void executeSync(true)}
      />

      <div className="main-column">
        {viewMode === 'list' && (
          <MobileNav
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            filterScope={filterScope}
            onFilterChange={handleFilterChange}
            selectedTag={selectedTag}
            onClearTag={() => setSelectedTag(null)}
            categories={categories}
            pendingCount={pendingCount}
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            syncStatus={syncStatus}
            isDriveConnected={isDriveConnected}
            onOpenSettings={openSettings}
            onTriggerSync={() => void executeSync(true)}
          />
        )}

        <main className="main-content">
          {viewMode === 'list' && (
            <NoteList
              allNotes={notes}
              notes={filteredNotes}
              categories={categories}
              filterScope={filterScope}
              selectedTag={selectedTag}
              searchQuery={searchQuery}
              sortMode={sortMode}
              onSortChange={setSortMode}
              onSelectNote={(id) => {
                setActiveNoteId(id);
                setViewMode('read');
                window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
              }}
              onCreateNew={openCreateEditor}
              onQuickAddPending={handleQuickAddPending}
              onQuickAddSubtopic={handleQuickAddSubtopic}
              onCreateSubtopicInEditor={openCreateSubtopicInEditor}
              onTagClick={handleTagToggle}
              onClearTag={() => setSelectedTag(null)}
              onClearAllFilters={() => {
                setSearchQuery('');
                setSelectedTag(null);
                setFilterScope({ type: 'all' });
              }}
            />
          )}

          {viewMode === 'read' && activeNote && (
            <NoteReader
              key={activeNote.id}
              note={activeNote}
              allNotes={notes}
              searchQuery={searchQuery}
              onBack={() => setViewMode('list')}
              onSelectNote={(id) => {
                setActiveNoteId(id);
                setViewMode('read');
                window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
              }}
              onEdit={openEditForActive}
              onDelete={handleDeleteNote}
              onToggleStatus={handleToggleStatus}
              onQuickAddSubtopic={handleQuickAddSubtopic}
              onCreateSubtopicInEditor={openCreateSubtopicInEditor}
              onCategoryClick={(cat) => {
                setFilterScope({ type: 'category', category: cat });
                setViewMode('list');
              }}
              onTagClick={(tag) => {
                setSelectedTag(tag);
                setViewMode('list');
              }}
            />
          )}

          {viewMode === 'edit' && (
            <NoteEditor
              key={editingNote?.id ?? `new-${newSubtopicParentId ?? 'root'}`}
              initialNote={editingNote}
              initialParentId={newSubtopicParentId}
              initialDraftTitle={newSubtopicDraftTitle}
              allNotes={notes}
              defaultCategory={defaultEditorCategory}
              categories={categories}
              existingTags={tagCounts.map((t) => t.tag)}
              onAddCategory={handleAddCategory}
              onSave={handleSaveNote}
              onCancel={() => {
                setEditingNote(null);
                setNewSubtopicParentId(undefined);
                setNewSubtopicDraftTitle(undefined);
                setViewMode(activeNote ? 'read' : 'list');
              }}
              onNotify={notify}
            />
          )}
        </main>

        {/* Mobile Floating Action Button */}
        {viewMode === 'list' && (
          <button
            type="button"
            className="mobile-fab"
            onClick={openCreateEditor}
            aria-label="新增問題"
            title="新增問題"
          >
            <Plus size={24} />
          </button>
        )}
      </div>

      {settingsOpen && (
        <SettingsModal
          initialTab={settingsTab}
          onClose={() => setSettingsOpen(false)}
          notes={notes}
          categories={categories}
          categoryCounts={categoryCounts}
          driveConfig={driveConfig}
          syncStatus={syncStatus}
          syncMessage={syncMessage}
          syncError={syncError}
          isDriveConnected={isDriveConnected}
          onUpdateDriveConfig={handleUpdateDriveConfig}
          onConnectAndSync={() => executeSync(true)}
          onManualSync={() => executeSync(true)}
          onDisconnectDrive={handleDisconnectDrive}
          onAddCategory={handleAddCategory}
          onRenameCategory={handleRenameCategory}
          onDeleteCategory={handleDeleteCategory}
          onDataReloaded={handleDataReloaded}
          onClearSampleNotes={handleClearSampleNotes}
          onNotify={notify}
        />
      )}

      {toast && (
        <div
          key={toast.id}
          className={`toast toast-${toast.tone}`}
          role="status"
          aria-live="polite"
        >
          {toast.text}
        </div>
      )}
    </div>
  );
};

export default App;
