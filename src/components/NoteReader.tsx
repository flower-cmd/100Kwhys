import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  CornerDownRight,
  Edit3,
  ExternalLink,
  FilePlus2,
  Hash,
  PenSquare,
  Trash2,
  X,
} from 'lucide-react';
import type { Note } from '../types/note';
import { formatFullDateTime, formatSourceHostname } from '../utils/ids';
import { highlightText, renderMarkdownContent } from '../utils/markdown';
import { buildSubtree, getAncestorChain, type NoteTreeNode } from '../utils/tree';
import { NoteImageView } from './NoteImageView';
import { Lightbox } from './Lightbox';

interface NoteReaderProps {
  note: Note;
  allNotes: Note[];
  searchQuery: string;
  onBack: () => void;
  onSelectNote: (noteId: string) => void;
  onEdit: () => void;
  onDelete: (note: Note) => Promise<void>;
  onToggleStatus: (note: Note) => Promise<void>;
  onQuickAddSubtopic: (parentNote: Note, title: string) => Promise<void>;
  onCreateSubtopicInEditor: (parentNote: Note, draftTitle?: string) => void;
  onCategoryClick: (category: string) => void;
  onTagClick: (tag: string) => void;
}

export const NoteReader: React.FC<NoteReaderProps> = ({
  note,
  allNotes,
  searchQuery,
  onBack,
  onSelectNote,
  onEdit,
  onDelete,
  onToggleStatus,
  onQuickAddSubtopic,
  onCreateSubtopicInEditor,
  onCategoryClick,
  onTagClick,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const [subSectionExpanded, setSubSectionExpanded] = useState(true);
  const [collapsedSubIds, setCollapsedSubIds] = useState<Set<string>>(new Set());
  const [addingSubtopic, setAddingSubtopic] = useState(false);
  const [subDraft, setSubDraft] = useState('');
  const [subBusy, setSubBusy] = useState(false);

  const ancestors = useMemo(
    () => getAncestorChain(allNotes, note.id),
    [allNotes, note.id]
  );

  const subtree = useMemo(
    () => buildSubtree(allNotes, note.id),
    [allNotes, note.id]
  );

  const totalSubtopics = useMemo(
    () => subtree.reduce((sum, node) => sum + 1 + node.descendantCount, 0),
    [subtree]
  );

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(note);
    } finally {
      setDeleting(false);
    }
  };

  const handleSubmitSubtopic = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = subDraft.trim();
    if (!clean || subBusy) return;
    setSubBusy(true);
    try {
      await onQuickAddSubtopic(note, clean);
      setSubDraft('');
      setAddingSubtopic(false);
      setSubSectionExpanded(true);
    } finally {
      setSubBusy(false);
    }
  };

  const toggleSubCollapse = (id: string) => {
    setCollapsedSubIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderSubtreeRow = (node: NoteTreeNode): React.ReactNode => {
    const hasKids = node.children.length > 0;
    const expanded = !collapsedSubIds.has(node.note.id);

    return (
      <li key={node.note.id} className="reader-sub-item">
        <div className="reader-sub-row">
          {hasKids ? (
            <button
              type="button"
              className="reader-sub-chevron"
              onClick={() => toggleSubCollapse(node.note.id)}
              aria-expanded={expanded}
              aria-label={expanded ? '收合下層副主題' : '展開下層副主題'}
            >
              {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
          ) : (
            <span className="reader-sub-leaf" aria-hidden="true">
              <CornerDownRight size={13} />
            </span>
          )}

          <button
            type="button"
            className="reader-sub-link"
            onClick={() => onSelectNote(node.note.id)}
          >
            <span className="reader-sub-title">{node.note.title}</span>
            {node.note.status === 'pending' ? (
              <span className="status-badge status-pending">
                <Clock size={11} />
                待查
              </span>
            ) : (
              <span className="status-badge status-solved">
                <CheckCircle2 size={11} />
                已解開
              </span>
            )}
          </button>
        </div>

        {hasKids && expanded && (
          <ul className="reader-sub-tree reader-sub-nested">
            {node.children.map((child) => renderSubtreeRow(child))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <article className="reader-view">
      <div className="view-toolbar">
        <button type="button" className="btn btn-ghost" onClick={onBack}>
          <ArrowLeft size={17} />
          返回列表
        </button>

        <div className="view-toolbar-actions">
          <button
            type="button"
            className="btn btn-subtle"
            onClick={() => {
              setSubSectionExpanded(true);
              setAddingSubtopic(true);
            }}
            title="接續此主題新增延伸副主題"
          >
            <FilePlus2 size={15} />
            新增副主題
          </button>

          <button
            type="button"
            className={`btn ${note.status === 'pending' ? 'btn-solved' : 'btn-subtle'}`}
            onClick={() => onToggleStatus(note)}
          >
            {note.status === 'pending' ? (
              <>
                <CheckCircle2 size={15} />
                標記為已解開
              </>
            ) : (
              <>
                <Clock size={15} />
                移回待查
              </>
            )}
          </button>

          <button type="button" className="btn btn-primary" onClick={onEdit}>
            <Edit3 size={15} />
            編輯
          </button>

          {confirmDelete ? (
            <div className="inline-confirm">
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={handleConfirmDelete}
                disabled={deleting}
              >
                {deleting
                  ? '刪除中...'
                  : totalSubtopics > 0
                    ? `確認刪除（保留 ${totalSubtopics} 副主題）`
                    : '確認刪除'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setConfirmDelete(false)}
                disabled={deleting}
              >
                取消
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="icon-btn icon-btn-danger"
              onClick={() => setConfirmDelete(true)}
              title="刪除這則筆記"
              aria-label="刪除這則筆記"
            >
              <Trash2 size={17} />
            </button>
          )}
        </div>
      </div>

      <div className="reader-container">
        {/* Ancestor Breadcrumb Trail when viewing a sub-topic */}
        {ancestors.length > 0 && (
          <nav className="reader-breadcrumb" aria-label="主題階層路徑">
            {ancestors.map((anc) => (
              <React.Fragment key={anc.id}>
                <button
                  type="button"
                  className="breadcrumb-link"
                  onClick={() => onSelectNote(anc.id)}
                >
                  {anc.title}
                </button>
                <ChevronRight size={13} className="breadcrumb-sep" aria-hidden="true" />
              </React.Fragment>
            ))}
            <span className="breadcrumb-current">目前副主題</span>
          </nav>
        )}

        <header className="reader-header">
          <div className="reader-badges">
            {note.status === 'pending' ? (
              <span className="status-badge status-pending">
                <Clock size={13} />
                待查清單
              </span>
            ) : (
              <span className="status-badge status-solved">
                <CheckCircle2 size={13} />
                已解開
              </span>
            )}

            <button
              type="button"
              className="cat-chip cat-chip-clickable"
              onClick={() => onCategoryClick(note.category)}
            >
              {note.category}
            </button>

            {note.isSample && (
              <span className="sample-badge" title="系統預設範例筆記，可直接編輯或刪除">
                範例筆記
              </span>
            )}
          </div>

          <h1 className="reader-title">{highlightText(note.title, searchQuery)}</h1>

          {note.tags.length > 0 && (
            <div className="reader-tags">
              {note.tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className="tag-pill"
                  onClick={() => onTagClick(tag)}
                >
                  <Hash size={12} />
                  {highlightText(tag, searchQuery)}
                </button>
              ))}
            </div>
          )}

          <div className="reader-dates">
            <span>建立於 {formatFullDateTime(note.createdAt)}</span>
            <span>·</span>
            <span>最後更新 {formatFullDateTime(note.updatedAt)}</span>
          </div>
        </header>

        <div className="reader-content">
          {renderMarkdownContent(note.content, searchQuery)}
        </div>

        {note.images.length > 0 && (
          <section className="reader-section" aria-label="相關圖片">
            <h2 className="reader-section-title">相關圖片（{note.images.length}）</h2>
            <div className={`reader-gallery ${note.images.length === 1 ? 'single' : ''}`}>
              {note.images.map((img, idx) => (
                <figure key={img.id} className="gallery-card">
                  <div
                    className="gallery-img-wrap"
                    onClick={() => setLightboxIndex(idx)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setLightboxIndex(idx);
                      }
                    }}
                  >
                    <NoteImageView
                      imageId={img.id}
                      alt={img.caption || note.title}
                      className="gallery-img"
                    />
                  </div>
                  {img.caption && (
                    <figcaption className="gallery-caption">
                      {highlightText(img.caption, searchQuery)}
                    </figcaption>
                  )}
                </figure>
              ))}
            </div>
          </section>
        )}

        {/* VS Code-style collapsible sub-topics section */}
        <section className="reader-section reader-subtopics-section" aria-label="延伸副主題">
          <div className="reader-sub-header">
            <button
              type="button"
              className="reader-sub-toggle"
              onClick={() => setSubSectionExpanded((v) => !v)}
              aria-expanded={subSectionExpanded}
            >
              {subSectionExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              <span>延伸副主題（{totalSubtopics}）</span>
            </button>

            <button
              type="button"
              className="btn btn-subtle btn-sm"
              onClick={() => {
                setSubSectionExpanded(true);
                setAddingSubtopic((v) => !v);
              }}
            >
              <FilePlus2 size={14} />
              新增副主題
            </button>
          </div>

          {subSectionExpanded && (
            <div className="reader-sub-body">
              {addingSubtopic && (
                <form className="inline-subtopic-creator" onSubmit={handleSubmitSubtopic}>
                  <CornerDownRight
                    size={15}
                    className="inline-creator-icon"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    className="inline-creator-input"
                    placeholder="輸入延伸問題，按 Enter 快速建立待查副主題..."
                    value={subDraft}
                    onChange={(e) => setSubDraft(e.target.value)}
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setAddingSubtopic(false);
                        setSubDraft('');
                      }
                    }}
                    disabled={subBusy}
                  />
                  <div className="inline-creator-actions">
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={!subDraft.trim() || subBusy}
                    >
                      建立
                    </button>
                    <button
                      type="button"
                      className="btn btn-subtle btn-sm"
                      onClick={() => {
                        const draft = subDraft.trim();
                        setAddingSubtopic(false);
                        setSubDraft('');
                        onCreateSubtopicInEditor(note, draft);
                      }}
                    >
                      <PenSquare size={13} />
                      編輯
                    </button>
                    <button
                      type="button"
                      className="icon-btn-sm"
                      onClick={() => {
                        setAddingSubtopic(false);
                        setSubDraft('');
                      }}
                      aria-label="取消"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </form>
              )}

              {subtree.length > 0 ? (
                <ul className="reader-sub-tree">
                  {subtree.map((child) => renderSubtreeRow(child))}
                </ul>
              ) : (
                !addingSubtopic && (
                  <p className="reader-sub-empty">
                    目前還沒有延伸副主題，想到相關追問時可點右上角「新增副主題」接續記錄。
                  </p>
                )
              )}
            </div>
          )}
        </section>

        {note.sources.length > 0 && (
          <section className="reader-section" aria-label="參考資料來源">
            <h2 className="reader-section-title">資料來源連結</h2>
            <ul className="sources-list">
              {note.sources.map((src, idx) => (
                <li key={`${src.url}-${idx}`}>
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="source-link-card"
                  >
                    <div className="source-link-text">
                      <span className="source-link-label">
                        {src.label || formatSourceHostname(src.url)}
                      </span>
                      <span className="source-link-url">{src.url}</span>
                    </div>
                    <ExternalLink size={15} className="source-link-icon" />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {lightboxIndex !== null && (
        <Lightbox
          images={note.images}
          currentIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onNavigate={(next) => setLightboxIndex(next)}
        />
      )}
    </article>
  );
};
