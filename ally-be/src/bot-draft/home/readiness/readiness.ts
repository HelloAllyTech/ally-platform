import { Injectable } from '@nestjs/common';
import { GoLiveGateService } from 'src/chatbot/safety/go-live-gate.service';

/**
 * AF1 §7c: the readiness function's published shape. For now a thin adapter over the go-live
 * gate's own checklist (`GoLiveGateService.checklist`), so the count the Copilot gives equals the
 * gate. FX20 D merges the checklist, the gate and the web pill into one function behind this.
 */
export type ReadinessWho = 'copilot' | 'builder' | 'owner';

export interface ReadinessItem {
  key: string;
  state: 'done' | 'todo';
  /** Who can close it: the Copilot (by a card), the builder on a screen, or the owner by hand. */
  who: ReadinessWho;
  reason: string;
  /** SV3-12 (E-18): where a person does it, in plain words. */
  where: string;
  /** SV3-8/12: the one click that closes it, where one does. */
  fix?: { field: string; value: string };
}

export interface Readiness {
  chatbotId: string;
  items: ReadinessItem[];
  /** The one count: pill, checklist, Copilot. */
  leftToDo: number;
  canGoLive: boolean;
  /** False while the gate's kill switch is off: shown, never enforced. */
  enforced: boolean;
}

/** The go-live gate's checklist, as the gate gives it. */
export interface GoLiveChecklist {
  ok: boolean;
  enforced: boolean;
  items: {
    item: string;
    done: boolean;
    message: string;
    fix?: { field: string; value: string };
  }[];
}

/**
 * SV3-12 (E-18): the screen each item is done on, so the Copilot names a place, not the reason
 * again. COPY: needs approval (SV3-12).
 */
const SAFETY_LIST = 'the Safety screen, under "Before you go live"';
export const READINESS_WHERE: Readonly<Record<string, string>> = {
  purpose: 'Answers',
  knowledge: 'Knowledge',
  clinical_approval: 'Knowledge',
  private_details: 'Knowledge',
  human_contact: 'Actions',
  organisation_only: 'Channels',
  languages: 'Settings → Languages',
};

/** Steps a Copilot card can close; the rest are run or accepted by a person on a screen. */
const COPILOT_CLOSES: ReadonlySet<string> = new Set([
  'purpose',
  'knowledge',
  'human_contact',
  'audience_age',
  'languages',
]);
const OWNER_CLOSES: ReadonlySet<string> = new Set(['terms', 'safety_terms']);

/** Pure. */
export function readinessOf(
  chatbotId: string,
  check: GoLiveChecklist,
): Readiness {
  const items: ReadinessItem[] = check.items.map((i) => ({
    key: i.item,
    state: i.done ? 'done' : 'todo',
    who: COPILOT_CLOSES.has(i.item)
      ? 'copilot'
      : OWNER_CLOSES.has(i.item)
        ? 'owner'
        : 'builder',
    reason: i.message,
    where: READINESS_WHERE[i.item] ?? SAFETY_LIST,
    ...(i.fix ? { fix: i.fix } : {}),
  }));
  return {
    chatbotId,
    items,
    leftToDo: items.filter((i) => i.state !== 'done').length,
    canGoLive: check.ok,
    enforced: check.enforced,
  };
}

@Injectable()
export class ReadinessService {
  constructor(private readonly gate: GoLiveGateService) {}

  async get(chatbotId: string): Promise<Readiness> {
    return readinessOf(
      chatbotId,
      (await this.gate.checklist(chatbotId)) as GoLiveChecklist,
    );
  }
}
