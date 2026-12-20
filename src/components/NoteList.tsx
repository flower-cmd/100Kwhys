import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  CornerDownRight,
  FilePlus2,
  Hash,
  Image as ImageIcon,
  Lightbulb,
  Link2,
  PenSquare,
  Plus,
  SearchX,
  X,
} from 'lucide-react';
import type { Note } from '../types/note';
import type { FilterScope } from './Sidebar';
import { buildSearchExcerpt } from '../utils/search';
import { highlightText } from '../utils/markdown';
import { formatShortDate } from '../utils/ids';
import { buildNoteTree, type NoteTreeNode } from '../utils/tree';
import { NoteImageView } from './NoteImageView';

export type SortMode = 'updated' | 'created' | 'title';

const COLLAPSED_STORAGE_KEY = '100kwhys_collapsed_topics';

interface NoteListProps {
  allNotes: Note[];
  notes: Note[];
  categories: string[];
  filterScope: FilterScope;
  selectedTag: string | null;
  searchQuery: string;
  sortMode: SortMode;
  onSortChange: (mode: SortMode) => void;
  onSelectNote: (noteId: string) => void;
  onCreateNew: () => void;
  onQuickAddPending: (title: string, category: string) => Promise<void>;
  onQuickAddSubtopic: (parentNote: Note, title: string) => Promise<void>;
  onCreateSubtopicInEditor: (parentNote: Note, draftTitle?: string) => void;
  onTagClick: (tag: string) => void;
  onClearTag: () => void;
  onClearAllFilters: () => void;
}

function collectParentIds(nodes: NoteTreeNode[], out: string[] = []): string[] {
  for (const node of nodes) {
    if (node.children.length > 0) {
      out.push(node.note.id);
      collectParentIds(node.children, out);
    }
  }
  return out;
}

export const NoteList: React.FC<NoteListProps> = ({
  allNotes,
  notes,
  categories,
  filterScope,
  selectedTag,
  searchQuery,
  sortMode,
  onSortChange,
  onSelectNote,
  onCreateNew,
  onQuickAddPending,
  onQuickAddSubtopic,
  onCreateSubtopicInEditor,
  onTagClick,
  onClearTag,
  onClearAllFilters,
}) => {
  const defaultQuickCat =
    filterScope.type === 'category' ? filterScope.category : categories[0] || '自然科學';

  const [quickTitle, setQuickTitle] = useState('');
  const [quickCategory, setQuickCategory] = useState<string>('');
  const [quickSubmitting, setQuickSubmitting] = useState(false);

  // VS Code-style expand/collapse state (stored as collapsed IDs so newly created subtopics start expanded)
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem(COLLAPSED_STORAGE_KEY);
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) return new Set(arr.filter((x) => typeof x === 'string'));
      }
    } catch {
      // ignore
    }
    return new Set();
  });

  // Inline VS Code-style "new subtopic" input directly under a chosen parent node
  const [addingUnderId, setAddingUnderId] = useState<string | null>(null);
  const [subtopicDraft, setSubtopicDraft] = useState('');
  const [subtopicBusy, setSubtopicBusy] = useState(false);
  const subtopicInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(Array.from(collapsedIds)));
    } catch {
      // ignore
    }
  }, [collapsedIds]);

  useEffect(() => {
    if (addingUnderId) {
      requestAnimationFrame(() => subtopicInputRef.current?.focus());
    }
  }, [addingUnderId]);

  const effectiveQuickCategory = quickCategory || defaultQuickCat;
  const isFiltered =
    Boolean(searchQuery.trim()) ||
    Boolean(selectedTag) ||
    filterScope.type !== 'all';

  const treeNodes = useMemo(
    () => buildNoteTree(allNotes, notes, isFiltered),
    [allNotes, notes, isFiltered]
  );

  const allParentIds = useMemo(() => collectParentIds(treeNodes), [treeNodes]);
  const hasAnySubtopics = allParentIds.length > 0;
  const allCollapsed =
    hasAnySubtopics && allParentIds.every((id) => collapsedIds.has(id));

  const headingTitle = (() => {
    if (searchQuery.trim()) return `搜尋「${searchQuery.trim()}」`;
    if (filterScope.type === 'all') return '全部問題';
    if (filterScope.type === 'solved') return '已解開';
    if (filterScope.type === 'pending') return '待查清單';
    return filterScope.category;
  })();

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    if (!trimmed || quickSubmitting) return;
    setQuickSubmitting(true);
    try {
      await onQuickAddPending(trimmed, effectiveQuickCategory);
      setQuickTitle('');
    } finally {
      setQuickSubmitting(false);
    }
  };

  const toggleNodeExpand = (noteId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(noteId)) next.delete(noteId);
      else next.add(noteId);
      return next;
    });
  };

  const expandNode = (noteId: string) => {
    setCollapsedIds((prev) => {
      if (!prev.has(noteId)) return prev;
      const next = new Set(prev);
      next.delete(noteId);
      return next;
    });
  };

  const handleToggleCollapseAll = () => {
    if (allCollapsed) {
      setCollapsedIds(new Set());
    } else {
      setCollapsedIds(new Set(allParentIds));
    }
  };

  const openInlineSubtopic = (noteId: string) => {
    expandNode(noteId);
    setAddingUnderId(noteId);
    setSubtopicDraft('');
  };

  const submitInlineSubtopic = async (parentNote: Note) => {
    const clean = subtopicDraft.trim();
    if (!clean || subtopicBusy) return;
    setSubtopicBusy(true);
    try {
      await onQuickAddSubtopic(parentNote, clean);
      setSubtopicDraft('');
      setAddingUnderId(null);
      expandNode(parentNote.id);
    } finally {
      setSubtopicBusy(false);
    }
  };

  const renderTreeNode = (node: NoteTreeNode): React.ReactNode => {
    const { note, children, depth, matchedDirectly, descendantCount } = node;
    const hasChildren = children.length > 0;
    const isAddingHere = addingUnderId === note.id;
    // Always auto-expand while actively searching or when adding a subtopic directly under this node
    const isExpanded =
      isAddingHere ||
      Boolean(searchQuery.trim()) ||
      !collapsedIds.has(note.id);

    const excerpt = buildSearchExcerpt(note.content, searchQuery, depth > 0 ? 95 : 125);
    const firstImage = note.images[0];

    return (
      <div key={note.id} className={`tree-node ${depth > 0 ? 'tree-node-child' : ''}`}>
        <article
          className={`note-card ${note.status === 'pending' ? 'is-pending' : ''} ${
            depth > 0 ? 'is-subtopic' : ''
          } ${!matchedDirectly ? 'is-context-parent' : ''}`}
          onClick={() => onSelectNote(note.id)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectNote(note.id);
            }
          }}
        >
          {/* Left VS Code-style expand/collapse chevron column */}
          {hasChildren && (
            <button
              type="button"
              className="tree-chevron-btn"
              onClick={(e) => {
                e.stopPropagation();
                toggleNodeExpand(note.id);
              }}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? '收合副主題' : '展開副主題'}
              title={isExpanded ? '收合副主題' : `展開 ${descendantCount} 個副主題`}
            >
              {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </button>
          )}

          <div className="note-card-body">
            <div className="note-card-top">
              <div className="note-card-title-row">
                {depth > 0 && (
                  <CornerDownRight
                    size={14}
                    className="subtopic-arrow-icon"
                    aria-hidden="true"
                  />
                )}
                <h3 className="note-card-title">
                  {highlightText(note.title, searchQuery)}
                </h3>
              </div>

              <div className="note-card-top-right">
                <button
                  type="button"
                  className="subtopic-add-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    openInlineSubtopic(note.id);
                  }}
                  title="在此主題下方新增副主題"
                  aria-label={`在「${note.title}」下方新增副主題`}
                >
                  <FilePlus2 size={14} />
                  <span>副主題</span>
                </button>

                {!matchedDirectly ? (
                  <span className="context-badge">上層主題</span>
                ) : note.status === 'pending' ? (
                  <span className="status-badge status-pending">
                    <Clock size={12} />
                    待查
                  </span>
                ) : (
                  <span className="status-badge status-solved">
                    <CheckCircle2 size={12} />
                    已解開
                  </span>
                )}
              </div>
            </div>

            {excerpt && (
              <p className="note-card-excerpt">
                {highlightText(excerpt, searchQuery)}
              </p>
            )}

            <div className="note-card-meta">
              <span className="cat-chip">{note.category}</span>

              {hasChildren && (
                <button
                  type="button"
                  className="subtopic-count-chip"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleNodeExpand(note.id);
                  }}
                  title={isExpanded ? '點擊收合副主題' : '點擊展開副主題'}
                >
                  {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  {descendantCount} 個副主題
                </button>
              )}

              {note.tags.slice(0, 3).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={`card-tag ${selectedTag === tag ? 'active' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onTagClick(tag);
                  }}
                >
                  #{highlightText(tag, searchQuery)}
                </button>
              ))}
              {note.tags.length > 3 && (
                <span className="card-tag-more">+{note.tags.length - 3}</span>
              )}

              <span className="meta-spacer" />

              {note.images.length > 0 && (
                <span className="meta-stat" title={`${note.images.length} 張圖片`}>
                  <ImageIcon size={13} />
                  {note.images.length}
                </span>
              )}
              {note.sources.length > 0 && (
                <span className="meta-stat" title={`${note.sources.length} 個參考來源`}>
                  <Link2 size={13} />
                  {note.sources.length}
                </span>
              )}
              <time className="meta-date" dateTime={new Date(note.updatedAt).toISOString()}>
                {formatShortDate(note.updatedAt)}
              </time>
            </div>
          </div>

          {firstImage && (
            <div className="note-card-thumb-wrap">
              <NoteImageView
                imageId={firstImage.id}
                alt={firstImage.caption || note.title}
                className="note-card-thumb"
              />
              {note.images.length > 1 && (
                <span className="thumb-count">+{note.images.length - 1}</span>
              )}
            </div>
          )}
        </article>

        {/* Indented children branch (VS Code Explorer style) */}
        {(isExpanded && (hasChildren || isAddingHere)) && (
          <div className={`tree-children ${depth >= 3 ? 'tree-children-capped' : ''}`}>
            {isAddingHere && (
              <form
                className="inline-subtopic-creator"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitInlineSubtopic(note);
                }}
              >
                <CornerDownRight size={15} className="inline-creator-icon" aria-hidden="true" />
                <input
                  ref={subtopicInputRef}
                  type="text"
                  className="inline-creator-input"
                  placeholder="輸入副主題問題，按 Enter 快速加入待查..."
                  value={subtopicDraft}
                  onChange={(e) => setSubtopicDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setAddingUnderId(null);
                      setSubtopicDraft('');
                    }
                  }}
                  disabled={subtopicBusy}
                  aria-label="輸入副主題標題"
                />
                <div className="inline-creator-actions">
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={!subtopicDraft.trim() || subtopicBusy}
                  >
                    建立
                  </button>
                  <button
                    type="button"
                    className="btn btn-subtle btn-sm"
                    onClick={() => {
                      const draft = subtopicDraft.trim();
                      setAddingUnderId(null);
                      setSubtopicDraft('');
                      onCreateSubtopicInEditor(note, draft);
                    }}
                    title="直接開啟完整編輯器撰寫答案與圖片"
                  >
                    <PenSquare size={13} />
                    編輯
                  </button>
                  <button
                    type="button"
                    className="icon-btn-sm"
                    onClick={() => {
                      setAddingUnderId(null);
                      setSubtopicDraft('');
                    }}
                    aria-label="取消新增副主題"
                  >
                    <X size={14} />
                  </button>
                </div>
              </form>
            )}

            {children.map((child) => renderTreeNode(child))}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="list-view" aria-label="筆記列表">
      <div className="list-header">
        <div className="list-header-left">
          <h2 className="list-title">{headingTitle}</h2>
          <span className="list-count">{notes.length} 則</span>
          {selectedTag && (
            <span className="active-tag-chip">
              <Hash size={12} />
              {selectedTag}
              <button
                type="button"
                onClick={onClearTag}
                aria-label="取消標籤篩選"
              >
                <X size={12} />
              </button>
            </span>
          )}
        </div>

        <div className="list-header-right">
          {hasAnySubtopics && !searchQuery.trim() && (
            <button
              type="button"
              className="btn btn-subtle btn-sm"
              onClick={handleToggleCollapseAll}
              title={allCollapsed ? '全部展開副主題' : '全部收合副主題'}
            >
              {allCollapsed ? (
                <>
                  <ChevronsUpDown size={14} />
                  全部展開
                </>
              ) : (
                <>
                  <ChevronsDownUp size={14} />
                  全部收合
                </>
              )}
            </button>
          )}

          <select
            className="sort-select"
            value={sortMode}
            onChange={(e) => onSortChange(e.target.value as SortMode)}
            aria-label="排序方式"
          >
            <option value="updated">最近更新</option>
            <option value="created">建立時間</option>
            <option value="title">標題排序</option>
          </select>

          <button
            type="button"
            className="btn btn-primary desktop-new-btn"
            onClick={onCreateNew}
          >
            <Plus size={16} />
            新增問題
          </button>
        </div>
      </div>

      {/* Zero-friction quick capture for pending top-level questions */}
      <form className="quick-capture" onSubmit={handleQuickSubmit}>
        <Lightbulb size={16} className="quick-capture-icon" aria-hidden="true" />
        <input
          type="text"
          className="quick-capture-input"
          placeholder="突然想到問題？按 Enter 快速加入待查清單..."
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
          disabled={quickSubmitting}
          aria-label="快速加入待查問題"
        />
        <select
          className="quick-capture-cat"
          value={effectiveQuickCategory}
          onChange={(e) => setQuickCategory(e.target.value)}
          aria-label="快速分類"
        >
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="btn btn-subtle btn-sm"
          disabled={!quickTitle.trim() || quickSubmitting}
        >
          記下
        </button>
      </form>

      {treeNodes.length === 0 ? (
        <div className="empty-state">
          <SearchX size={38} className="empty-icon" />
          {searchQuery.trim() || selectedTag ? (
            <>
              <h3>找不到符合條件的問題</h3>
              <p>試試看換個關鍵字，或清除目前的搜尋與標籤篩選。</p>
              <button
                type="button"
                className="btn btn-subtle"
                onClick={onClearAllFilters}
              >
                清除篩選條件
              </button>
            </>
          ) : filterScope.type === 'pending' ? (
            <>
              <h3>待查清單目前是空的</h3>
              <p>生活中突然想到好奇的事，可以在上方輸入框快速記下，有空再查資料補上答案。</p>
            </>
          ) : (
            <>
              <h3>這裡還沒有任何筆記</h3>
              <p>點擊「新增問題」，開始建立你的個人十萬個為什麼百科吧！</p>
              <button type="button" className="btn btn-primary" onClick={onCreateNew}>
                <Plus size={16} />
                新增第一則問題
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="note-tree-list">
          {treeNodes.map((node) => renderTreeNode(node))}
        </div>
      )}
    </section>
  );
};
