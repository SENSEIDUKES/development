/**
 * Workshop preview for the SEIHouse Timing Map: one audio file with every
 * sound on time. It plays the scene published in `public/timing-map/shore-gate/`
 * (The Shore Gate: two voices, the sect gong and an atmosphere change), built
 * by `npm run build:timing-map-scene`.
 *
 * Nothing here is simulated. The audio file and its map are the published
 * pair; the gong and the atmosphere play live through the Workshop's real
 * reader mixer, at the reader's saved levels. Revision 2 is the same scene
 * with one line made longer.
 */
import { useState } from 'react';
import { TimingMapStage, type TimingStagePair } from '../../../components/timing-map/development/TimingMapStage';
import { SHORE_GATE, SHORE_GATE_REVISIONS } from '../../../components/timing-map/development/shoreGateScene';
import { timingPairNames } from '../../../components/timing-map/shared/format';
import { FeatureWorkspace } from '../../FeatureWorkspace';
import { workshopEntries } from '../../manifest';
import { WorkshopActionButton } from '../rewards/RewardWorkshopKit';

const entry = workshopEntries.find(candidate => candidate.id === 'timing-map')!;

const FOLDER = '/timing-map/shore-gate/';
const NOTES: Record<number, string> = {
  1: 'The scene as first written.',
  2: 'One line made longer. Every sound after it moved with its words; nobody wrote a time.',
};
const pairOf = (revision: number): TimingStagePair => {
  const names = timingPairNames(SHORE_GATE.baseName, revision);
  return { revision, map: FOLDER + names.map, audio: FOLDER + names.audio, note: NOTES[revision] };
};
const PAIRS = SHORE_GATE_REVISIONS.map(pairOf);
const [FIRST, LAST] = [PAIRS[0], PAIRS[PAIRS.length - 1]];

type PairState = 'matching' | 'wrong-map';

const STATES: { id: PairState; label: string; description: string; pairs: readonly TimingStagePair[] }[] = [
  { id: 'matching', label: 'Matching pair', pairs: PAIRS,
    description: 'Each revision plays with its own map. The gong and the atmosphere change are played live at the times the map gives.' },
  { id: 'wrong-map', label: 'Wrong map for the file', pairs: [{ ...FIRST, audio: LAST.audio, note: `Revision ${FIRST.revision}’s map, handed revision ${LAST.revision}’s audio file.` }],
    description: 'A map is trusted only with the exact file it was built for. Handed another file, the player plays the audio alone: no line is lit and no sound is played over it.' },
];

export function TimingMapWorkspace() {
  const [state, setState] = useState<PairState>('matching');
  const current = STATES.find(option => option.id === state)!;
  return (
    <FeatureWorkspace
      entry={entry}
      workshopControls={{
        description: 'The published scene, played for real: its audio file, its map, and the Workshop’s reader mixer with your saved levels. Only the wrong-map state is staged.',
        defaultSection: 'states',
        sections: [{
          id: 'states',
          description: current.description,
          content: (
            <div className="flex flex-wrap gap-2">
              {STATES.map(option => (
                <WorkshopActionButton key={option.id} pressed={state === option.id} onClick={() => setState(option.id)}>{option.label}</WorkshopActionButton>
              ))}
            </div>
          ),
        }],
      }}
      renderDevelopment={() => (
        <div className="mx-auto max-w-5xl px-0 pb-10 pt-4 sm:px-8 sm:pt-6">
          {/* The stage takes the screen left under the Workshop's header; on a short screen (a phone on its side) it takes the whole screen and the page scrolls to it. */}
          <div className="overflow-hidden border-white/10 sm:rounded-2xl sm:border" style={{ ['--timing-stage-height' as string]: 'max(min(52rem, calc(100dvh - 6rem)), min(26rem, 100dvh))' }}>
            <TimingMapStage key={state} title={SHORE_GATE.title} pairs={current.pairs} />
          </div>
        </div>
      )}
    />
  );
}
