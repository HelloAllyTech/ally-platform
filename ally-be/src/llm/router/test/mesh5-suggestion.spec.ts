import {
  BUILDER_MODEL_ALLOWLIST,
  toOpenRouterModel,
} from '../openrouter-model';
import { suggestionFor } from '../recipe/recipe-view.service';

/** MESH5 §2e: a builder sees an approved model only where they chose their own. */

const [OWN, APPROVED] = BUILDER_MODEL_ALLOWLIST.map(toOpenRouterModel);
const approved = (over: Record<string, unknown> = {}) => [
  {
    job: 'whatsapp-agent-step',
    toModel: APPROVED,
    why: 'cheaper' as const,
    evidence: [
      { day: '2026-12-10', source: 'bench' },
      { day: '2026-12-17', source: 'live' },
    ],
    ...over,
  },
];

describe('MESH5 wisdom suggestion on a part', () => {
  it('suggests the approved model, with why and the newest evidence day', () => {
    expect(
      suggestionFor('bot', { model: OWN, source: 'part' }, approved()),
    ).toEqual({
      model: APPROVED,
      why: 'cheaper',
      testedOn: '2026-12-17',
      sources: ['bench', 'live'],
    });
  });

  it('nothing for a part on Ally’s default: it already moved with the approval', () => {
    expect(
      suggestionFor('bot', { model: OWN, source: 'ally' }, approved()),
    ).toBeNull();
  });

  it('nothing when the part already uses it, the job differs, or only public benchmarks back it', () => {
    expect(
      suggestionFor('bot', { model: APPROVED, source: 'bot' }, approved()),
    ).toBeNull();
    expect(
      suggestionFor('memory', { model: OWN, source: 'part' }, approved()),
    ).toBeNull();
    expect(
      suggestionFor(
        'bot',
        { model: OWN, source: 'part' },
        approved({ evidence: [{ day: '2026-12-01', source: 'public' }] }),
      ),
    ).toBeNull();
  });

  it('nothing for a model off Ally’s list', () => {
    expect(
      suggestionFor(
        'bot',
        { model: OWN, source: 'part' },
        approved({ toModel: 'someone/off-list' }),
      ),
    ).toBeNull();
  });
});
