import { useState } from 'react';
import type { CodexPictureCard, CodexPictures } from '../shared/storyCodex';

/**
 * Manifest, wherever a Codex card is opened (in the Codex, or over the chapter
 * from a glowing name): which cards' pictures are being made, why one could
 * not be, and the call that makes one. A card already being made is not asked
 * for twice.
 */
export function useCodexManifest(pictures: CodexPictures | undefined) {
  const [making, setMaking] = useState<Record<string, true>>({});
  const [problems, setProblems] = useState<Record<string, string>>({});
  const manifest = (card: CodexPictureCard) => {
    if (!pictures || making[card.key]) return;
    setMaking(current => ({ ...current, [card.key]: true }));
    setProblems(({ [card.key]: _, ...rest }) => rest);
    pictures.manifest(card).catch((error: unknown) => {
      setProblems(current => ({ ...current, [card.key]: error instanceof Error && error.message ? error.message : 'The picture could not be made. Please try again.' }));
    }).finally(() => setMaking(({ [card.key]: _, ...rest }) => rest));
  };
  return { making, problems, manifest };
}
