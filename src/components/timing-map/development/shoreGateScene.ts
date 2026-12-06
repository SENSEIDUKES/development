import { ATMOSPHERE_CHANGE_KIND, SOUND_CUE_KIND, type AtmosphereChangeAttachment, type SoundCueAttachment } from '@seihouse/sen/audio';
import {
  buildReadAloudScript, findSpokenLines, SPEAKER_KIND, speakerAttachmentId,
  type ReadAloudLine, type ReadAloudScript, type SpeakerAttachment,
} from '@seihouse/sen/reader-runtime';
import type { TimingSpeaker } from '../shared/format';
import { chapterRunningOrder, type ChapterTimingInput } from './chapterRunningOrder';

/**
 * The Timing Map's first scene: one short Novel Expanded scene, written as
 * the same records a saved chapter keeps (paragraphs, a speaker record, a
 * Sound Cue, an atmosphere change), so the build runs the real mapping. Two
 * voices, a one-off sound and an atmosphere change.
 *
 * The scene has two revisions. The second makes one line longer and changes
 * nothing else: nobody writes a time, and each sound stays on its words.
 *
 * The Library has no door-slam recording yet, so the scene's one-off sound is
 * the sect gong, one of its sharpest recordings. Swapping in a door slam is
 * one record here.
 */
export const SHORE_GATE = Object.freeze({
  work: 'workshop-timing-map',
  unit: 'shore-gate',
  language: 'en',
  chapterNumber: 1,
  title: 'The Shore Gate',
  /** The pair's name before its revision: `shore-gate.r1.mp3`. */
  baseName: 'shore-gate',
  heroine: 'Lin Yue',
  gong: 'https://media.seihouse.org/SEN/AUDIO/CUE/Locations/Signatures/Sect_Gong_1.mp3',
  openingAtmosphere: 'sen-atmosphere-wind-strong-wind-2',
  changedAtmosphere: 'sen-atmosphere-waves-strong-waves-1',
});

const ARRIVAL = 'Lin Yue reached the shore gate as the last light failed.';
/** Revision 2: the same line, longer. */
const ARRIVAL_LONGER = 'Lin Yue reached the shore gate as the last light failed over the water, three days later than she had sworn.';
const GONG = 'The sect gong sounded once behind her, and the gate swung shut.';
const SPOKEN = '“There is no going back now,” she said.';
const SEA = 'She turned to the sea. The tide roared back.';

/** The words each sound sits on. A sound is tied to its words, never to a time. */
const GONG_WORDS = 'The sect gong sounded';
const WAVES_WORD = 'roared';

export const SHORE_GATE_REVISIONS = [1, 2] as const;
export type ShoreGateRevision = (typeof SHORE_GATE_REVISIONS)[number];

export interface ShoreGateChapter {
  revision: ShoreGateRevision;
  paragraphs: { id: string; text: string }[];
  speakers: SpeakerAttachment[];
  soundCues: SoundCueAttachment[];
  changes: AtmosphereChangeAttachment[];
}

const span = (blockId: string, text: string, words: string) => {
  const startOffset = text.indexOf(words);
  if (startOffset < 0) throw new Error(`"${words}" is not in ${blockId}.`);
  return { level: 'span' as const, blockId, startOffset, endOffset: startOffset + words.length, selectedText: words };
};

/** The scene as a saved chapter keeps it, at one of its revisions. */
export function shoreGateChapter(revision: ShoreGateRevision): ShoreGateChapter {
  const paragraphs = [`${revision === 1 ? ARRIVAL : ARRIVAL_LONGER} ${GONG}`, SPOKEN, SEA]
    .map((text, index) => ({ id: `c${SHORE_GATE.chapterNumber}-p${index + 1}`, text }));
  const [arrival, spoken, sea] = paragraphs;
  const said = findSpokenLines(spoken.text)[0];
  // A record keeps the id it was placed with; an edit before it moves its words, not its name.
  const placed = span(arrival.id, `${ARRIVAL} ${GONG}`, GONG_WORDS);
  return {
    revision,
    paragraphs,
    speakers: [{
      id: speakerAttachmentId(spoken.id, said.start, said.end),
      kind: SPEAKER_KIND,
      anchor: { level: 'span', blockId: spoken.id, startOffset: said.start, endOffset: said.end, selectedText: spoken.text.slice(said.start, said.end) },
      payload: { origin: 'manual', speaker: SHORE_GATE.heroine, protagonist: true },
    }],
    soundCues: [{
      id: `sound-cue:${arrival.id}:${placed.startOffset}-${placed.endOffset}`,
      kind: SOUND_CUE_KIND,
      anchor: span(arrival.id, arrival.text, GONG_WORDS),
      payload: {
        origin: 'manual',
        sound: 'gong strikes',
        energy: 'high',
        cue: { publicUrl: SHORE_GATE.gong, provenance: { catalogId: 'library-default-cues', version: '1' }, category: 'locations' },
      },
    }],
    changes: [{
      id: 'atmosphere-change:shore-gate',
      kind: ATMOSPHERE_CHANGE_KIND,
      anchor: span(sea.id, sea.text, WAVES_WORD),
      payload: { atmosphereId: SHORE_GATE.changedAtmosphere },
    }],
  };
}

/** The scene as Read Aloud speaks it. */
export function shoreGateScript(chapter: ShoreGateChapter): ReadAloudScript {
  return buildReadAloudScript({
    chapterNumber: SHORE_GATE.chapterNumber,
    title: SHORE_GATE.title,
    language: SHORE_GATE.language,
    paragraphs: chapter.paragraphs,
    speakers: chapter.speakers,
    mainCharacter: { names: [SHORE_GATE.heroine], others: [] },
    soundCues: chapter.soundCues,
  });
}

/** The scene's running order at a revision, given who voices each line. */
export function shoreGateOrder(revision: ShoreGateRevision, cast: (line: ReadAloudLine) => TimingSpeaker, captions?: ChapterTimingInput['atmosphereCaption']) {
  const chapter = shoreGateChapter(revision);
  return chapterRunningOrder({
    work: SHORE_GATE.work,
    unit: SHORE_GATE.unit,
    language: SHORE_GATE.language,
    title: SHORE_GATE.title,
    script: shoreGateScript(chapter),
    cast,
    openingAtmosphere: SHORE_GATE.openingAtmosphere,
    changes: chapter.changes,
    atmosphereCaption: captions,
  });
}
