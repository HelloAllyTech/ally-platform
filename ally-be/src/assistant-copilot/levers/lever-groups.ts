import type { ConfigFieldDef, ConfigGroup } from '../config/config-fields';
import { familyOf } from '../config/lever-merges';
import { LEVER_CATALOGUE, leverForField, ownFields } from './lever-catalogue';
import { LEVER_GROUPS, type LeverGroup } from './lever.types';

/**
 * The lever catalogue's eight groups as a builder meets them: each one's name and the one question
 * it answers [LD-0001]. The form pane shows its settings in these groups, in `LEVER_GROUPS` order,
 * and the config snapshot (`ConfigRegistryService.snapshot`) carries them so the form never keeps
 * its own copy.
 */
// COPY: needs approval. Every label and question below.
export const LEVER_GROUP_INFO: Readonly<
  Record<LeverGroup, { label: string; question: string }>
> = {
  about: { label: 'About the bot', question: 'Who is it, and who is it for?' },
  knowledge: { label: 'Knowledge', question: 'What does it know?' },
  answers: { label: 'Answers', question: 'How does it answer?' },
  conversations: {
    label: 'Conversations',
    question: 'What does a conversation look like?',
  },
  actions: { label: 'Actions', question: 'What can it do?' },
  safety_privacy: {
    label: 'Safety and privacy',
    question: 'How does it keep people safe?',
  },
  channels: { label: 'Channels', question: 'Where can people reach it?' },
  running: {
    label: 'Running it',
    question: 'Who runs it, what does it cost, and is it working?',
  },
};

/** One group as the snapshot carries it. */
export interface LeverGroupView {
  id: LeverGroup;
  label: string;
  question: string;
}

/** The eight groups in the order a builder sees them, each with its name and question. */
export const leverGroupViews = (): LeverGroupView[] =>
  LEVER_GROUPS.map((id) => ({ id, ...LEVER_GROUP_INFO[id] }));

/**
 * Where a field no catalogue entry lists goes: the group nearest the registry group it was filed
 * under before the eight groups. Today every field is listed (`test/lever-groups.spec.ts` checks),
 * so this only catches a field added to the registry before the catalogue learns it.
 */
const NEAREST_GROUP: Readonly<Record<ConfigGroup, LeverGroup>> = {
  personality: 'about',
  answering: 'answers',
  knowledge: 'knowledge',
  safety: 'safety_privacy',
  channels: 'channels',
  settings: 'running',
};

/**
 * The group a registry field is shown in: the group of the lever that owns it. A merged lever's
 * field, or one of its parts, belongs to the lever written through its main field (`familyOf`);
 * any other field to the catalogue entry that lists it in `status.fields`, or, for a field that was
 * cut, the group that entry kept. A field no entry lists falls back to `NEAREST_GROUP`.
 */
export function leverGroupOf(
  field: Pick<ConfigFieldDef, 'name' | 'group'>,
): LeverGroup {
  const main = familyOf(field.name)?.main ?? field.name;
  const lever = leverForField(main);
  if (lever) return lever.group;
  const entry = LEVER_CATALOGUE.find((e) => ownFields(e).includes(field.name));
  return entry?.group ?? NEAREST_GROUP[field.group];
}
