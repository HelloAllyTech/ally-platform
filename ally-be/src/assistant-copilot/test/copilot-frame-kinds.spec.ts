import { readFileSync } from 'fs';
import { join } from 'path';
import { COPILOT_FRAME_KINDS } from '../constants/assistant-copilot.constants';

/**
 * RX1 C6: a frame a tool emits that neither the turn nor the panel knows is dropped, and the
 * owner never sees it (the refusal line and its "Open Safety" button were). Every `event:` a
 * copilot tool emits has a home in `COPILOT_FRAME_KINDS`, and the orchestrator keeps each one.
 */
describe('copilot frame kinds (RX1 C6)', () => {
  const source = (file: string) =>
    readFileSync(join(__dirname, '..', 'service', file), 'utf8');

  it('every frame a tool emits is listed', () => {
    const emitted = [
      ...source('assistant-copilot-tools.service.ts').matchAll(
        /event: '([a-z_]+)'/g,
      ),
    ].map((m) => m[1]);
    expect(emitted.length).toBeGreaterThan(5);
    for (const kind of new Set(emitted)) {
      expect(Object.keys(COPILOT_FRAME_KINDS)).toContain(kind);
    }
  });

  it('the orchestrator keeps every listed frame on the turn, under its key', () => {
    const orchestrator = source('assistant-copilot-orchestrator.service.ts');
    const thread = source('assistant-copilot-thread.service.ts');
    for (const [kind, key] of Object.entries(COPILOT_FRAME_KINDS)) {
      if (!key || kind === 'question') continue;
      expect(orchestrator).toContain(`frame.event === '${kind}'`);
      expect(thread).toContain(`list('${key}')`);
    }
  });
});
