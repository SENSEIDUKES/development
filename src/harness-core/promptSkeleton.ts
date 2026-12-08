/**
 * Prompt skeleton parts-list machinery.
 *
 * A prompt skeleton fixes the order and headings a model call is laid out in.
 * Every piece of text the model reads belongs to one named part, and
 * composition rejects missing or unknown parts. Product-specific headings and
 * copy remain with each host.
 */

export interface PromptSkeleton<
  TSystemPart extends string = string,
  TUserPart extends string = string,
> {
  readonly systemParts: readonly TSystemPart[];
  readonly userParts: readonly TUserPart[];
  readonly headings: Readonly<Record<TSystemPart | TUserPart, string>>;
}

/** Returns every part of a prompt skeleton in reading order: system parts, then user parts. */
export const promptSkeletonParts = <
  TSystemPart extends string,
  TUserPart extends string,
>(
  skeleton: PromptSkeleton<TSystemPart, TUserPart>,
): ReadonlyArray<TSystemPart | TUserPart> => [
  ...skeleton.systemParts,
  ...skeleton.userParts,
];

/**
 * Composes a message from its fixed parts list and headings. Fails closed if
 * any body key is outside `parts` or any declared part is missing.
 */
export const composePromptParts = <TPart extends string>(
  parts: readonly TPart[],
  headings: Readonly<Record<TPart, string>>,
  bodies: Readonly<Record<TPart, string | readonly string[]>>,
): string => {
  const allowed = new Set<string>(parts);
  for (const key of Object.keys(bodies)) {
    if (!allowed.has(key)) {
      throw new Error(`Prompt part "${key}" is outside the prompt skeleton.`);
    }
  }
  const blocks: string[] = [];
  for (const part of parts) {
    if (!Object.hasOwn(bodies, part)) {
      throw new Error(`Prompt part "${part}" is missing from the prompt skeleton.`);
    }
    blocks.push(headings[part]);
    const body = bodies[part];
    if (typeof body === 'string') blocks.push(body);
    else blocks.push(...body);
  }
  return blocks.join('\n\n');
};

/** Returns top-level `# ` heading lines in a composed prompt message, in order. */
export const promptSkeletonHeadingsOf = (text: string): string[] =>
  text.split('\n').filter(line => line.startsWith('# '));

/**
 * Verifies that `text` opens with the first part's heading and carries every
 * expected heading once, in order, with no extra top-level heading.
 */
export const assertPromptSkeleton = <TPart extends string>(
  text: string,
  parts: readonly TPart[],
  headings: Readonly<Record<TPart, string>>,
): void => {
  const expected = parts.map(part => headings[part]);
  const actual = promptSkeletonHeadingsOf(text);
  if (expected.length > 0 && !text.startsWith(`${expected[0]}\n\n`)) {
    throw new Error(`Prompt must open with "${expected[0]}".`);
  }
  if (actual.length !== expected.length || actual.some((heading, index) => heading !== expected[index])) {
    throw new Error(`Prompt headings do not match the prompt skeleton: expected [${expected.join(', ')}], got [${actual.join(', ')}].`);
  }
};
