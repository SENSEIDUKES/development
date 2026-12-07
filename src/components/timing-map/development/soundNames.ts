/**
 * How a Novel Expanded map names its live sounds, so a player can find them:
 * a Sound Cue by the address of its recording (the chapter's cue record holds
 * it), an atmosphere by the id the reader mixer knows it by.
 */

/** The sound a cue plays, named by the address of its recording. */
export const cueSound = (address: string): string => `cue:${address}`;
/** A cue sound's address; undefined for any other sound. */
export const cueSoundAddress = (sound: string): string | undefined => (sound.startsWith('cue:') ? sound.slice('cue:'.length) : undefined);
/** An atmosphere, named by the id the reader mixer knows it by. */
export const atmosphereSound = (atmosphereId: string): string => `atmosphere:${atmosphereId}`;
/** An atmosphere sound's mixer id; undefined for any other sound. */
export const atmosphereSoundId = (sound: string): string | undefined => (sound.startsWith('atmosphere:') ? sound.slice('atmosphere:'.length) : undefined);
