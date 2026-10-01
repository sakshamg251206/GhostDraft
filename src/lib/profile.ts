/** Splits pasted writing samples on separator lines made of three or more dashes. */
export function splitSamples(profile: string): string[] {
  return profile
    .split(/^\s*-{3,}.*$/m)
    .map((sample) => sample.trim())
    .filter(Boolean);
}
