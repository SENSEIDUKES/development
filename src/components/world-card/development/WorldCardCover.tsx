import { useState } from 'react';
import { BookOpen } from 'lucide-react';

/** Cover art shared by every card and the overview. */
export function WorldCardCover({ src, title, decorative = false, loading = 'lazy', fallbackCover = false, hideFallback = false }: {
  src?: string; title: string; decorative?: boolean; loading?: 'eager' | 'lazy';
  fallbackCover?: boolean; hideFallback?: boolean;
}) {
  const [failedSource, setFailedSource] = useState<string>();
  const imageUrl = src?.trim();

  if (!imageUrl || failedSource === imageUrl) {
    if (hideFallback) return null;
    return <div className="world-card-cover-fallback" aria-hidden={decorative || undefined}
      role={decorative ? undefined : 'img'} aria-label={decorative ? undefined : `Cover art unavailable for ${title}`}>
      <BookOpen size={28} aria-hidden="true" />
      <span>Cover unavailable</span>
    </div>;
  }

  return <img className="world-card-cover-image" data-fallback-cover={fallbackCover || undefined} src={imageUrl}
    alt={decorative ? '' : `Cover art for ${title}`}
    loading={loading} referrerPolicy="no-referrer" onError={() => setFailedSource(imageUrl)} />;
}
