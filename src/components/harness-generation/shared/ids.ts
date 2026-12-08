import type { HarnessStoryHead } from '../../../narrative/generation';

export {
  cloneHarnessValue,
  defaultHarnessRuntime,
  stableHarnessId,
  type HarnessRuntime,
} from '@seihouse/harness';

export const chapterTitleFallback = (chapterNumber: number) => `Chapter ${chapterNumber}`;

export const emptyStoryHead = (): HarnessStoryHead => ({ nextChapterNumber: 1 });
