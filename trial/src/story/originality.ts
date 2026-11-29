// A guard that the game stays its own. The names below belong to another
// game's inner voices and systems. Ours are drawn from the Court, the Bank and
// the body of Josef K., so none of these may ever appear as the name or the id
// of a voice, a group, an idea, a meter or a counter. validate.ts enforces it.

/** Names and terms that belong to another game, as that game writes them. */
export const BORROWED_TERMS: readonly string[] = [
  'Logic',
  'Encyclopedia',
  'Rhetoric',
  'Drama',
  'Conceptualization',
  'Visual Calculus',
  'Volition',
  'Inland Empire',
  'Empathy',
  'Authority',
  'Esprit de Corps',
  'Suggestion',
  'Endurance',
  'Pain Threshold',
  'Physical Instrument',
  'Electrochemistry',
  'Shivers',
  'Half Light',
  'Hand/Eye Coordination',
  'Perception',
  'Reaction Speed',
  'Savoir Faire',
  'Interfacing',
  'Composure',
  'Thought Cabinet',
  'Intellect',
  'Psyche',
  'Physique',
  'Motorics',
  'Morale',
];

/** Lowercase letters and digits only, so that "Half Light", "half_light" and "Half-Light" all compare equal. */
export function normaliseTerm(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const BY_NORMAL_FORM: ReadonlyMap<string, string> = new Map(BORROWED_TERMS.map((term) => [normaliseTerm(term), term]));

/** The borrowed term the text amounts to, or null when it is our own. */
export function borrowedTerm(text: string): string | null {
  return BY_NORMAL_FORM.get(normaliseTerm(text)) ?? null;
}
