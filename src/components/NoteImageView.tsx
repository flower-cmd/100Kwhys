import React, { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { getCachedImageUrl, loadImageObjectUrl } from '../utils/imageUrlCache';

interface NoteImageViewProps {
  imageId: string;
  alt: string;
  className?: string;
  onClick?: () => void;
}

export const NoteImageView: React.FC<NoteImageViewProps> = ({
  imageId,
  alt,
  className = '',
  onClick,
}) => {
  const [src, setSrc] = useState<string | null>(() => getCachedImageUrl(imageId) ?? null);
  const [loading, setLoading] = useState<boolean>(() => !getCachedImageUrl(imageId));

  useEffect(() => {
    let cancelled = false;
    const cached = getCachedImageUrl(imageId);
    if (cached) {
      setSrc(cached);
      setLoading(false);
      return;
    }

    setLoading(true);
    loadImageObjectUrl(imageId)
      .then((url) => {
        if (!cancelled) {
          setSrc(url);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSrc(null);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [imageId]);

  if (loading) {
    return <div className={`img-placeholder ${className}`} aria-label="圖片載入中" />;
  }

  if (!src) {
    return (
      <div className={`img-missing ${className}`} title="圖片尚未下載至本機，請同步 Google 雲端硬碟">
        <ImageOff size={20} />
        <span>待同步圖片</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt || '筆記圖片'}
      className={className}
      loading="lazy"
      onClick={onClick}
    />
  );
};
