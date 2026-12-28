import type { CopilotChecklistDeps } from 'src/copilot-core/gateway/copilot-deps';

/** AF2 step 4: one eval run's two owner ticks on the checklist, made up. */
export class CopilotEvalChecklist implements CopilotChecklistDeps {
  private now: { shared: boolean; learnedChecked: boolean };

  constructor(
    seed: { shared?: boolean; learnedChecked?: boolean } | undefined,
    private readonly assertBot: (chatbotId: string) => void,
  ) {
    this.now = {
      shared: seed?.shared ?? false,
      learnedChecked: seed?.learnedChecked ?? false,
    };
  }

  marks(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve({ ...this.now });
  }

  mark(chatbotId: string, _userId: number, mark: 'shared' | 'learned_checked') {
    this.assertBot(chatbotId);
    if (mark === 'shared') this.now.shared = true;
    else this.now.learnedChecked = true;
    return Promise.resolve();
  }
}
