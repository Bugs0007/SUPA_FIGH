// Pure checks for the feedback forms (unit tested). Each returns the first problem as a sentence, or null.
// Limits match the table checks in supabase/schema.sql (docs/ONLINE-FEATURES.md).

export const LIMITS = {
  message: 2000,
  contact: 120,
  anime: 80,
  character: 80,
  formName: 60,
  abilityName: 60,
  abilityDesc: 300,
  notes: 1000,
  minAbilities: 1,
  maxAbilities: 8,
  forms: 4,
  reviewBody: 280,
  reviewName: 24,
} as const;

export const FEEDBACK_KINDS = ['bug', 'idea', 'balance', 'other'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export interface FeedbackDraft {
  kind: string;
  message: string;
  contact: string;
}

export function validateFeedback(d: FeedbackDraft): string | null {
  if (!(FEEDBACK_KINDS as readonly string[]).includes(d.kind)) return 'Choose a type.';
  const m = d.message.trim();
  if (!m) return 'Write a message.';
  if (m.length > LIMITS.message) return `The message is too long (max ${LIMITS.message} characters).`;
  if (d.contact.trim().length > LIMITS.contact) return `The contact is too long (max ${LIMITS.contact} characters).`;
  return null;
}

export interface CharRequestDraft {
  anime: string;
  character: string;
  /** a base form picture is chosen */
  baseImage: boolean;
  forms: { name: string; image: boolean }[];
  abilities: { name: string; description: string }[];
  notes: string;
  consent: boolean;
}

export function validateCharRequest(d: CharRequestDraft): string | null {
  const anime = d.anime.trim(), character = d.character.trim();
  if (!anime) return 'Write the anime name.';
  if (anime.length > LIMITS.anime) return `The anime name is too long (max ${LIMITS.anime} characters).`;
  if (!character) return 'Write the character name.';
  if (character.length > LIMITS.character) return `The character name is too long (max ${LIMITS.character} characters).`;
  if (!d.baseImage) return 'Add a picture of the base form.';
  if (d.forms.length !== LIMITS.forms) return `Add exactly ${LIMITS.forms} power forms.`;
  for (let i = 0; i < d.forms.length; i++) {
    const f = d.forms[i], name = f.name.trim();
    if (!name) return `Write a name for power form ${i + 1}.`;
    if (name.length > LIMITS.formName) return `The name of power form ${i + 1} is too long (max ${LIMITS.formName} characters).`;
    if (!f.image) return `Add a picture for power form ${i + 1}.`;
  }
  if (d.abilities.length < LIMITS.minAbilities) return 'Add at least 1 ability.';
  if (d.abilities.length > LIMITS.maxAbilities) return `Add at most ${LIMITS.maxAbilities} abilities.`;
  for (let i = 0; i < d.abilities.length; i++) {
    const a = d.abilities[i], name = a.name.trim(), desc = a.description.trim();
    if (!name) return `Write a name for ability ${i + 1}.`;
    if (name.length > LIMITS.abilityName) return `The name of ability ${i + 1} is too long (max ${LIMITS.abilityName} characters).`;
    if (!desc) return `Write a description for ability ${i + 1}.`;
    if (desc.length > LIMITS.abilityDesc) return `The description of ability ${i + 1} is too long (max ${LIMITS.abilityDesc} characters).`;
  }
  if (d.notes.trim().length > LIMITS.notes) return `The notes are too long (max ${LIMITS.notes} characters).`;
  if (!d.consent) return 'Tick the box to confirm you only upload reference pictures.';
  return null;
}

export interface ReviewDraft {
  stars: number;
  body: string;
  name: string;
}

export function validateReview(d: ReviewDraft): string | null {
  if (!Number.isInteger(d.stars) || d.stars < 1 || d.stars > 5) return 'Choose 1 to 5 stars.';
  const b = d.body.trim();
  if (!b) return 'Write a review.';
  if (b.length > LIMITS.reviewBody) return `The review is too long (max ${LIMITS.reviewBody} characters).`;
  if (d.name.trim().length > LIMITS.reviewName) return `The name is too long (max ${LIMITS.reviewName} characters).`;
  return null;
}
