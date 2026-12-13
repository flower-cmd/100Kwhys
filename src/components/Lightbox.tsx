import React, { useEffect } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { NoteImage } from '../types/note';
import { NoteImageView } from './NoteImageView';

interface LightboxProps {
  images: NoteImage[];
  currentIndex: number;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
}

export const Lightbox: React.FC<LightboxProps> = ({
  images,
  currentIndex,
  onClose,
  onNavigate,
}) => {
  const image = images[currentIndex];

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && images.length > 1) {
        onNavigate((currentIndex - 1 + images.length) % images.length);
      }
      if (e.key === 'ArrowRight' && images.length > 1) {
        onNavigate((currentIndex + 1) % images.length);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [currentIndex, images.length, onClose, onNavigate]);

  if (!image) return null;

  return (
    <div
      className="lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="圖片檢視"
      onClick={onClose}
    >
      <button
        type="button"
        className="lightbox-close"
        onClick={onClose}
        aria-label="關閉圖片檢視"
      >
        <X size={24} />
      </button>

      {images.length > 1 && (
        <button
          type="button"
          className="lightbox-nav lightbox-prev"
          onClick={(e) => {
            e.stopPropagation();
            onNavigate((currentIndex - 1 + images.length) % images.length);
          }}
          aria-label="上一張圖片"
        >
          <ChevronLeft size={28} />
        </button>
      )}

      <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
        <NoteImageView
          imageId={image.id}
          alt={image.caption || image.filename}
          className="lightbox-img"
        />
        <div className="lightbox-meta">
          <span>{image.caption || image.filename}</span>
          {images.length > 1 && (
            <span className="lightbox-counter">
              {currentIndex + 1} / {images.length}
            </span>
          )}
        </div>
      </div>

      {images.length > 1 && (
        <button
          type="button"
          className="lightbox-nav lightbox-next"
          onClick={(e) => {
            e.stopPropagation();
            onNavigate((currentIndex + 1) % images.length);
          }}
          aria-label="下一張圖片"
        >
          <ChevronRight size={28} />
        </button>
      )}
    </div>
  );
};
