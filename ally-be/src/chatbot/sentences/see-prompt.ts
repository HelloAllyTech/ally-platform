import type { ChatTurn } from '../engine/chatbot-engine.types';
import { instructionParts, personaRequest } from '../engine/knowledge-request';

/**
 * TE1 (ENGINE-SPEC §10.2) "See the prompt": a run's instructions, part by part, assembled by the
 * same functions that build the real request, so what it shows is what the model gets. Ally's
 * parts are locked; the owner's instruction is the one part they edit. Pure.
 */
export interface PromptSection {
  part:
    | 'owner_instructions'
    | 'voice'
    | 'reply_style'
    | 'owner_rules'
    | 'safety';
  /** Ally's fixed part: shown greyed, with a lock. */
  locked: boolean;
  label: string;
  text: string;
}

const LABELS: Record<PromptSection['part'], string> = {
  owner_instructions: 'Your instructions',
  voice: "Its voice (from Ally's template)",
  reply_style: 'How replies read',
  owner_rules: 'Your rules for this reply',
  safety: 'Safety rules (always on)',
};

export function promptSections(turn: ChatTurn): PromptSection[] {
  const parts = instructionParts(turn);
  const persona = personaRequest(turn);
  const section = (
    part: PromptSection['part'],
    text: string | undefined,
    locked = true,
  ): PromptSection[] =>
    text?.trim() ? [{ part, locked, label: LABELS[part], text }] : [];
  return [
    // Always shown, even empty, so the owner has a place to write.
    {
      part: 'owner_instructions',
      locked: false,
      label: LABELS.owner_instructions,
      text: parts.own,
    },
    ...section('voice', parts.voice),
    ...section('reply_style', parts.style),
    ...section('owner_rules', parts.rules),
    ...section('safety', persona?.safety_rules),
  ];
}
