import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bold,
  CheckCircle2,
  Clock,
  Cloud,
  CornerDownRight,
  Eye,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  PenLine,
  Plus,
  Quote,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type { Note, NoteImage, NoteSource, NoteStatus } from '../types/note';
import { compressImage, formatBytes } from '../utils/imageCompressor';
import { generateImageId, generateNoteId, normalizeUrl } from '../utils/ids';
import { deleteImageBlob, putImageBlob } from '../db/storage';
import { registerImageBlobUrl, revokeImageObjectUrl } from '../utils/imageUrlCache';
import { renderMarkdownContent } from '../utils/markdown';
import { getParentSelectOptions } from '../utils/tree';
import { NoteImageView } from './NoteImageView';

interface NoteEditorProps {
  initialNote: Note | null;
  initialParentId?: string;
  initialDraftTitle?: string;
  allNotes: Note[];
  defaultCategory: string;
  categories: string[];
  existingTags: string[];
  onAddCategory: (name: string) => Promise<void>;
  onSave: (note: Note, removedDriveFileIds: string[]) => Promise<void>;
  onCancel: () => void;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export const NoteEditor: React.FC<NoteEditorProps> = ({
  initialNote,
  initialParentId,
  initialDraftTitle,
  allNotes,
  defaultCategory,
  categories,
  existingTags,
  onAddCategory,
  onSave,
  onCancel,
  onNotify,
}) => {
  const [title, setTitle] = useState(initialNote?.title ?? initialDraftTitle ?? '');
  const [parentId, setParentId] = useState<string>(
    initialNote?.parentId ?? initialParentId ?? ''
  );
  const [category, setCategory] = useState(
    initialNote?.category || defaultCategory || categories[0] || '自然科學'
  );
  const [status, setStatus] = useState<NoteStatus>(initialNote?.status ?? 'pending');
  const [tags, setTags] = useState<string[]>(initialNote?.tags ?? []);
  const [tagInput, setTagInput] = useState('');
  const [content, setContent] = useState(initialNote?.content ?? '');
  const [images, setImages] = useState<NoteImage[]>(initialNote?.images ?? []);
  const [sources, setSources] = useState<NoteSource[]>(initialNote?.sources ?? []);

  const [sourceLabel, setSourceLabel] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [newCategoryOpen, setNewCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  const [editorTab, setEditorTab] = useState<'write' | 'preview'>('write');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [saving, setSaving] = useState(false);

  const newlyAddedImageIdsRef = useRef<Set<string>>(new Set());
  const removedImagesRef = useRef<NoteImage[]>([]);
  const savedRef = useRef(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const parentOptions = useMemo(
    () => getParentSelectOptions(allNotes, initialNote?.id),
    [allNotes, initialNote?.id]
  );

  const selectedParent = useMemo(
    () => (parentId ? allNotes.find((n) => n.id === parentId) ?? null : null),
    [allNotes, parentId]
  );

  // Clean up newly uploaded IndexedDB blobs if user discards the editor without saving
  useEffect(() => {
    return () => {
      if (!savedRef.current && newlyAddedImageIdsRef.current.size > 0) {
        for (const id of newlyAddedImageIdsRef.current) {
          void deleteImageBlob(id);
          revokeImageObjectUrl(id);
        }
      }
    };
  }, []);

  const processImageFiles = useCallback(
    async (files: File[] | Blob[]) => {
      const validFiles = files.filter((f) => f.type.startsWith('image/') || f.size > 0);
      if (validFiles.length === 0) return;

      setUploadingImage(true);
      const added: NoteImage[] = [];
      let totalOriginal = 0;
      let totalCompressed = 0;

      try {
        for (const file of validFiles) {
          const compressed = await compressImage(file);
          const id = generateImageId();
          const filename = `${id}.${compressed.extension}`;

          await putImageBlob({
            id,
            blob: compressed.blob,
            mimeType: compressed.mimeType,
            size: compressed.size,
            updatedAt: Date.now(),
          });
          registerImageBlobUrl(id, compressed.blob);
          newlyAddedImageIdsRef.current.add(id);

          totalOriginal += compressed.originalSize;
          totalCompressed += compressed.size;

          added.push({
            id,
            filename,
            caption: '',
            mimeType: compressed.mimeType,
            size: compressed.size,
            width: compressed.width,
            height: compressed.height,
            createdAt: Date.now(),
          });
        }

        if (added.length > 0) {
          setImages((prev) => [...prev, ...added]);
          const formatLabel = added[0].mimeType.includes('webp') ? 'WebP' : 'JPEG';
          onNotify(
            added.length === 1
              ? `已加入圖片並自動壓縮：${formatBytes(totalOriginal)} → ${formatBytes(totalCompressed)} (${formatLabel})`
              : `已加入 ${added.length} 張圖片並壓縮至 ${formatBytes(totalCompressed)}`,
            'success'
          );
        }
      } catch (err) {
        onNotify(err instanceof Error ? err.message : '圖片處理失敗，請重試', 'error');
      } finally {
        setUploadingImage(false);
      }
    },
    [onNotify]
  );

  // Paste image directly with Ctrl + V anywhere in editor
  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      const imageFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }

      if (imageFiles.length > 0) {
        e.preventDefault();
        void processImageFiles(imageFiles);
      }
    },
    [processImageFiles]
  );

  const handleSave = useCallback(async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      onNotify('請輸入問題標題', 'error');
      return;
    }

    setSaving(true);
    try {
      const now = Date.now();
      const pendingTag = tagInput.replace(/^#+/, '').trim();
      const finalTags = pendingTag
        ? Array.from(new Set([...tags, pendingTag]))
        : tags;

      const pendingSourceUrl = normalizeUrl(sourceUrl);
      const finalSources = pendingSourceUrl
        ? [
            ...sources,
            {
              url: pendingSourceUrl,
              label: sourceLabel.trim() || undefined,
            },
          ]
        : sources;

      const noteToSave: Note = {
        id: initialNote?.id || generateNoteId(),
        parentId: parentId || undefined,
        title: cleanTitle,
        category: category || categories[0] || '自然科學',
        tags: finalTags,
        status,
        content,
        images,
        sources: finalSources,
        createdAt: initialNote?.createdAt ?? now,
        updatedAt: now,
        isSample: undefined,
      };

      const removedDriveIds: string[] = [];
      for (const removed of removedImagesRef.current) {
        await deleteImageBlob(removed.id);
        revokeImageObjectUrl(removed.id);
        if (removed.driveFileId) {
          removedDriveIds.push(removed.driveFileId);
        }
      }

      savedRef.current = true;
      await onSave(noteToSave, removedDriveIds);
    } finally {
      setSaving(false);
    }
  }, [
    categories,
    category,
    content,
    images,
    initialNote,
    onNotify,
    onSave,
    parentId,
    sourceLabel,
    sourceUrl,
    sources,
    status,
    tagInput,
    tags,
    title,
  ]);

  // Ctrl+S / Cmd+S shortcut to save
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSave]);

  const addTag = (raw: string) => {
    const cleaned = raw.replace(/^#+/, '').trim();
    if (!cleaned) return;
    if (!tags.includes(cleaned)) {
      setTags((prev) => [...prev, cleaned]);
    }
    setTagInput('');
  };

  const handleTagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
      e.preventDefault();
      addTag(tagInput);
    } else if (e.key === 'Backspace' && !tagInput && tags.length > 0) {
      setTags((prev) => prev.slice(0, -1));
    }
  };

  const handleCreateCategory = async () => {
    const clean = newCategoryName.trim();
    if (!clean) return;
    await onAddCategory(clean);
    setCategory(clean);
    setNewCategoryName('');
    setNewCategoryOpen(false);
  };

  const applyFormat = (type: 'bold' | 'italic' | 'h3' | 'ul' | 'ol' | 'quote' | 'hr') => {
    const el = textareaRef.current;
    if (!el) return;

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end);

    let replacement = '';
    let nextCursorStart = start;
    let nextCursorEnd = end;

    if (type === 'bold') {
      const inner = selected || '重點文字';
      replacement = `**${inner}**`;
      nextCursorStart = start + 2;
      nextCursorEnd = start + 2 + inner.length;
    } else if (type === 'italic') {
      const inner = selected || '斜體文字';
      replacement = `*${inner}*`;
      nextCursorStart = start + 1;
      nextCursorEnd = start + 1 + inner.length;
    } else if (type === 'h3') {
      const prefix = start > 0 && content[start - 1] !== '\n' ? '\n### ' : '### ';
      const inner = selected || '小標題';
      replacement = `${prefix}${inner}`;
      nextCursorStart = start + prefix.length;
      nextCursorEnd = start + prefix.length + inner.length;
    } else if (type === 'ul') {
      const lines = (selected || '清單項目').split('\n');
      const prefix = start > 0 && content[start - 1] !== '\n' ? '\n' : '';
      replacement = prefix + lines.map((l) => `- ${l}`).join('\n');
      nextCursorStart = start + replacement.length;
      nextCursorEnd = nextCursorStart;
    } else if (type === 'ol') {
      const lines = (selected || '步驟項目').split('\n');
      const prefix = start > 0 && content[start - 1] !== '\n' ? '\n' : '';
      replacement = prefix + lines.map((l, idx) => `${idx + 1}. ${l}`).join('\n');
      nextCursorStart = start + replacement.length;
      nextCursorEnd = nextCursorStart;
    } else if (type === 'quote') {
      const lines = (selected || '補充說明或引文').split('\n');
      const prefix = start > 0 && content[start - 1] !== '\n' ? '\n' : '';
      replacement = prefix + lines.map((l) => `> ${l}`).join('\n');
      nextCursorStart = start + replacement.length;
      nextCursorEnd = nextCursorStart;
    } else if (type === 'hr') {
      const prefix = start > 0 && content[start - 1] !== '\n' ? '\n\n' : '\n';
      replacement = `${prefix}---\n\n`;
      nextCursorStart = start + replacement.length;
      nextCursorEnd = nextCursorStart;
    }

    const updated = content.slice(0, start) + replacement + content.slice(end);
    setContent(updated);
    setEditorTab('write');

    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursorStart, nextCursorEnd);
    });
  };

  const handleRemoveImage = (img: NoteImage) => {
    setImages((prev) => prev.filter((item) => item.id !== img.id));
    if (newlyAddedImageIdsRef.current.has(img.id)) {
      newlyAddedImageIdsRef.current.delete(img.id);
      void deleteImageBlob(img.id);
      revokeImageObjectUrl(img.id);
    } else {
      removedImagesRef.current.push(img);
    }
  };

  const handleMoveImage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= images.length) return;
    setImages((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const handleAddSource = () => {
    const normalized = normalizeUrl(sourceUrl);
    if (!normalized) return;
    setSources((prev) => [
      ...prev,
      {
        url: normalized,
        label: sourceLabel.trim() || undefined,
      },
    ]);
    setSourceUrl('');
    setSourceLabel('');
  };

  const suggestedTags = existingTags
    .filter((t) => !tags.includes(t))
    .filter((t) => !tagInput.trim() || t.toLowerCase().includes(tagInput.trim().toLowerCase()))
    .slice(0, 8);

  return (
    <section className="editor-view" onPaste={handlePaste} aria-label="編輯筆記">
      <div className="view-toolbar">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          <ArrowLeft size={17} />
          取消
        </button>

        <div className="view-toolbar-actions">
          <div className="status-segmented" role="radiogroup" aria-label="筆記狀態">
            <button
              type="button"
              role="radio"
              aria-checked={status === 'pending'}
              className={`seg-btn ${status === 'pending' ? 'active seg-pending' : ''}`}
              onClick={() => setStatus('pending')}
            >
              <Clock size={14} />
              待查
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={status === 'solved'}
              className={`seg-btn ${status === 'solved' ? 'active seg-solved' : ''}`}
              onClick={() => setStatus('solved')}
            >
              <CheckCircle2 size={14} />
              已解開
            </button>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleSave()}
            disabled={saving || uploadingImage}
          >
            <Save size={15} />
            {saving ? '儲存中...' : '儲存'}
          </button>
        </div>
      </div>

      <div className="editor-container">
        {selectedParent && (
          <div className="editor-parent-banner">
            <CornerDownRight size={15} />
            <span>
              副主題所屬於：<strong>{selectedParent.title}</strong>
            </span>
          </div>
        )}

        <input
          type="text"
          className="editor-title-input"
          placeholder={
            selectedParent
              ? `輸入接續「${selectedParent.title}」的副主題問題...`
              : '輸入你的問題，例如：天空為什麼是藍色的？'
          }
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          autoFocus={!initialNote}
        />

        {/* Parent Topic Picker (allows attaching/nesting under any topic or making top-level) */}
        <div className="form-field">
          <label className="field-label" htmlFor="note-parent-select">
            所屬上層主題（選填，可作為延伸副主題收納在該主題下方）
          </label>
          <select
            id="note-parent-select"
            className="input-control"
            value={parentId}
            onChange={(e) => {
              const nextParentId = e.target.value;
              setParentId(nextParentId);
              if (nextParentId && !initialNote) {
                const targetParent = allNotes.find((n) => n.id === nextParentId);
                if (targetParent) setCategory(targetParent.category);
              }
            }}
          >
            <option value="">（無 — 設為頂層主題）</option>
            {parentOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="editor-meta-grid">
          <div className="form-field">
            <label className="field-label" htmlFor="note-category-select">
              主分類
            </label>
            <div className="category-select-row">
              <select
                id="note-category-select"
                className="input-control"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-subtle btn-sm"
                onClick={() => setNewCategoryOpen((v) => !v)}
                title="新增主分類"
              >
                <Plus size={14} />
                新增
              </button>
            </div>
            {newCategoryOpen && (
              <div className="inline-add-cat">
                <input
                  type="text"
                  className="input-control input-sm"
                  placeholder="新分類名稱..."
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleCreateCategory();
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void handleCreateCategory()}
                >
                  建立
                </button>
              </div>
            )}
          </div>

          <div className="form-field">
            <label className="field-label" htmlFor="note-tags-input">
              標籤（按 Enter 新增，可跨領域複選）
            </label>
            <div className="tags-input-box">
              {tags.map((tag) => (
                <span key={tag} className="editor-tag-chip">
                  #{tag}
                  <button
                    type="button"
                    onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                    aria-label={`移除標籤 ${tag}`}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
              <input
                id="note-tags-input"
                type="text"
                className="tags-inline-input"
                placeholder={tags.length === 0 ? '例如：光學、百鬼夜行...' : '新增標籤...'}
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleTagKeyDown}
                onBlur={() => {
                  if (tagInput.trim()) addTag(tagInput);
                }}
              />
            </div>

            {suggestedTags.length > 0 && (
              <div className="tag-suggestions">
                {suggestedTags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className="tag-suggest-btn"
                    onClick={() => addTag(t)}
                  >
                    + #{t}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Lightweight Markdown Toolbar & Content Editor */}
        <div className="editor-content-card">
          <div className="format-toolbar">
            <div className="format-buttons">
              <button
                type="button"
                className="fmt-btn"
                onClick={() => applyFormat('bold')}
                title="粗體 (**文字**)"
                aria-label="粗體"
              >
                <Bold size={15} />
              </button>
              <button
                type="button"
                className="fmt-btn"
                onClick={() => applyFormat('italic')}
                title="斜體 (*文字*)"
                aria-label="斜體"
              >
                <Italic size={15} />
              </button>
              <button
                type="button"
                className="fmt-btn"
                onClick={() => applyFormat('h3')}
                title="小標題 (###)"
                aria-label="小標題"
              >
                <Heading3 size={15} />
              </button>
              <span className="fmt-sep" aria-hidden="true" />
              <button
                type="button"
                className="fmt-btn"
                onClick={() => applyFormat('ul')}
                title="條列清單"
                aria-label="條列清單"
              >
                <List size={15} />
              </button>
              <button
                type="button"
                className="fmt-btn"
                onClick={() => applyFormat('ol')}
                title="編號清單"
                aria-label="編號清單"
              >
                <ListOrdered size={15} />
              </button>
              <button
                type="button"
                className="fmt-btn"
                onClick={() => applyFormat('quote')}
                title="補充引言"
                aria-label="補充引言"
              >
                <Quote size={15} />
              </button>
              <button
                type="button"
                className="fmt-btn"
                onClick={() => applyFormat('hr')}
                title="分隔線"
                aria-label="分隔線"
              >
                <Minus size={15} />
              </button>
              <span className="fmt-sep" aria-hidden="true" />
              <button
                type="button"
                className="fmt-btn fmt-btn-text"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingImage}
                title="上傳圖片（或直接 Ctrl+V 貼上）"
              >
                <ImagePlus size={15} />
                <span>插入圖片</span>
              </button>
            </div>

            <div className="editor-mode-tabs">
              <button
                type="button"
                className={`mode-tab ${editorTab === 'write' ? 'active' : ''}`}
                onClick={() => setEditorTab('write')}
              >
                <PenLine size={13} />
                撰寫
              </button>
              <button
                type="button"
                className={`mode-tab ${editorTab === 'preview' ? 'active' : ''}`}
                onClick={() => setEditorTab('preview')}
              >
                <Eye size={13} />
                預覽
              </button>
            </div>
          </div>

          {editorTab === 'write' ? (
            <textarea
              ref={textareaRef}
              className="editor-textarea"
              placeholder="寫下你查到的原因、歷史故事或想法...&#10;&#10;小提示：電腦版可直接按 Ctrl + V 貼上截圖，圖片會自動轉成 WebP 壓縮並同步至 Google 雲端硬碟。"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={12}
            />
          ) : (
            <div className="editor-preview-pane">
              {renderMarkdownContent(content)}
            </div>
          )}
        </div>

        {/* Images Section */}
        <div className="editor-section">
          <div className="editor-section-header">
            <h3>相關圖片（{images.length}）</h3>
            <span className="editor-section-hint">
              自動縮放並壓縮為 WebP（≤ 200KB），直接存於 Google 雲端硬碟 <code>images/</code> 資料夾
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="visually-hidden"
            onChange={(e) => {
              const list = e.target.files ? Array.from(e.target.files) : [];
              if (list.length > 0) {
                void processImageFiles(list);
              }
              e.target.value = '';
            }}
          />

          <div
            className={`image-dropzone ${dragOver ? 'drag-over' : ''}`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const files = Array.from(e.dataTransfer.files || []).filter((f) =>
                f.type.startsWith('image/')
              );
              if (files.length > 0) {
                void processImageFiles(files);
              }
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
          >
            <ImagePlus size={22} />
            <span>
              {uploadingImage
                ? '正在壓縮圖片...'
                : '點擊從裝置／相簿挑選圖片、拖曳檔案至此，或直接按 Ctrl + V 貼上截圖'}
            </span>
          </div>

          {images.length > 0 && (
            <div className="editor-image-list">
              {images.map((img, idx) => (
                <div key={img.id} className="editor-image-item">
                  <div className="editor-image-thumb-box">
                    <NoteImageView
                      imageId={img.id}
                      alt={img.caption || img.filename}
                      className="editor-image-thumb"
                    />
                  </div>
                  <div className="editor-image-details">
                    <input
                      type="text"
                      className="input-control input-sm"
                      placeholder="圖片說明（選填，例如：瑞利散射示意圖）"
                      value={img.caption}
                      onChange={(e) => {
                        const val = e.target.value;
                        setImages((prev) =>
                          prev.map((item) =>
                            item.id === img.id ? { ...item, caption: val } : item
                          )
                        );
                      }}
                    />
                    <div className="editor-image-meta">
                      <span>
                        {formatBytes(img.size)}
                        {img.width && img.height ? ` · ${img.width}×${img.height}` : ''}
                      </span>
                      {img.driveFileId && (
                        <span className="synced-mini-badge">
                          <Cloud size={12} />
                          已存於雲端硬碟
                        </span>
                      )}
                      <div className="editor-image-actions">
                        {images.length > 1 && (
                          <>
                            <button
                              type="button"
                              className="icon-btn-sm"
                              disabled={idx === 0}
                              onClick={() => handleMoveImage(idx, -1)}
                              title="往前移"
                              aria-label="往前移"
                            >
                              <ArrowLeft size={13} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn-sm"
                              disabled={idx === images.length - 1}
                              onClick={() => handleMoveImage(idx, 1)}
                              title="往後移"
                              aria-label="往後移"
                            >
                              <ArrowRight size={13} />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className="icon-btn-sm icon-btn-danger"
                          onClick={() => handleRemoveImage(img)}
                          title="移除圖片"
                          aria-label="移除圖片"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sources Section */}
        <div className="editor-section">
          <div className="editor-section-header">
            <h3>資料來源連結</h3>
            <span className="editor-section-hint">方便日後複查原文或維基百科出處</span>
          </div>

          {sources.length > 0 && (
            <ul className="editor-sources-list">
              {sources.map((src, idx) => (
                <li key={`${src.url}-${idx}`} className="editor-source-row">
                  <Link2 size={15} className="source-row-icon" />
                  <div className="editor-source-info">
                    <span className="editor-source-label">{src.label || src.url}</span>
                    {src.label && <span className="editor-source-url">{src.url}</span>}
                  </div>
                  <button
                    type="button"
                    className="icon-btn-sm icon-btn-danger"
                    onClick={() =>
                      setSources((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="移除資料來源"
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="add-source-row">
            <input
              type="text"
              className="input-control input-sm source-label-input"
              placeholder="來源標題（選填，例如：維基百科）"
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
            />
            <input
              type="url"
              className="input-control input-sm source-url-input"
              placeholder="貼上網址 https://..."
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddSource();
                }
              }}
            />
            <button
              type="button"
              className="btn btn-subtle btn-sm"
              onClick={handleAddSource}
              disabled={!sourceUrl.trim()}
            >
              <Plus size={14} />
              加入
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
