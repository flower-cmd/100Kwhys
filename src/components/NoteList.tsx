import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Hash,
  Image as ImageIcon,
  Lightbulb,
  Link2,
  Plus,
  SearchX,
  X,
} from 'lucide-react';
import type { Note } from '../types/note';
import type { FilterScope } from './Sidebar';
import { buildSearchExcerpt } from '../utils/search';
import { highlightText } from '../utils/markdown';
import { formatShortDate } from '../utils/ids';
import { NoteImageView } from './NoteImageView';

export type SortMode = 'updated' | 'created' | 'title';

interface NoteListProps {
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
  onTagClick: (tag: string) => void;
  onClearTag: () => void;
  onClearAllFilters: () => void;
}

export const NoteList: React.FC<NoteListProps> = ({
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
  onTagClick,
  onClearTag,
  onClearAllFilters,
}) => {
  const defaultQuickCat =
    filterScope.type === 'category' ? filterScope.category : categories[0] || '自然科學';

  const [quickTitle, setQuickTitle] = useState('');
  const [quickCategory, setQuickCategory] = useState<string>('');
  const [quickSubmitting, setQuickSubmitting] = useState(false);

  const effectiveQuickCategory = quickCategory || defaultQuickCat;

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

      {/* Zero-friction quick capture for pending questions */}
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

      {notes.length === 0 ? (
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
        <div className="note-cards">
          {notes.map((note) => {
            const excerpt = buildSearchExcerpt(note.content, searchQuery, 125);
            const firstImage = note.images[0];

            return (
              <article
                key={note.id}
                className={`note-card ${note.status === 'pending' ? 'is-pending' : ''}`}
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
                <div className="note-card-body">
                  <div className="note-card-top">
                    <h3 className="note-card-title">
                      {highlightText(note.title, searchQuery)}
                    </h3>
                    {note.status === 'pending' ? (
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

                  {excerpt && (
                    <p className="note-card-excerpt">
                      {highlightText(excerpt, searchQuery)}
                    </p>
                  )}

                  <div className="note-card-meta">
                    <span className="cat-chip">{note.category}</span>

                    {note.tags.slice(0, 4).map((tag) => (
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
                    {note.tags.length > 4 && (
                      <span className="card-tag-more">+{note.tags.length - 4}</span>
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
            );
          })}
        </div>
      )}
    </section>
  );
};
