import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Hash,
  Trash2,
} from 'lucide-react';
import type { Note } from '../types/note';
import { formatFullDateTime, formatSourceHostname } from '../utils/ids';
import { highlightText, renderMarkdownContent } from '../utils/markdown';
import { NoteImageView } from './NoteImageView';
import { Lightbox } from './Lightbox';

interface NoteReaderProps {
  note: Note;
  searchQuery: string;
  onBack: () => void;
  onEdit: () => void;
  onDelete: (note: Note) => Promise<void>;
  onToggleStatus: (note: Note) => Promise<void>;
  onCategoryClick: (category: string) => void;
  onTagClick: (tag: string) => void;
}

export const NoteReader: React.FC<NoteReaderProps> = ({
  note,
  searchQuery,
  onBack,
  onEdit,
  onDelete,
  onToggleStatus,
  onCategoryClick,
  onTagClick,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(note);
    } finally {
      setDeleting(false);
    }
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
                {deleting ? '刪除中...' : '確認刪除'}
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
