import {
  builderFeatures,
  FIELD_GUIDE,
  TOPIC_GUIDE,
} from '../config/capability-guide';
import {
  explainFor,
  LEARN_MODE_GUIDE,
  TEACHING_GUIDE,
} from '../config/explain';
import { MISTAKE_COPY, MISTAKE_KEYS } from '../mistakes/mistakes';

const ALL_ON = {
  ...builderFeatures(),
  sessions: true,
} as ReturnType<typeof builderFeatures>;

describe('the Why? explainer (Good Bots phase 3)', () => {
  it('explains a change card by its registry field', () => {
    expect(explainFor({ field: 'introduction' }, ALL_ON)).toMatchObject({
      about: FIELD_GUIDE.introduction.about,
      when: FIELD_GUIDE.introduction.when,
    });
  });

  it('explains a topic', () => {
    expect(explainFor({ topic: 'architecture' }, ALL_ON)).toEqual({
      title: TOPIC_GUIDE.architecture.title,
      about: TOPIC_GUIDE.architecture.text,
    });
  });

  it('has reviewed words behind the Why? of most Heads-up cards', () => {
    const covered = MISTAKE_KEYS.filter((key) =>
      explainFor({ lever: MISTAKE_COPY[key].lever }, ALL_ON),
    );
    expect(covered.length).toBeGreaterThanOrEqual(MISTAKE_KEYS.length / 2);
  });

  it('shows nothing when there is nothing reviewed', () => {
    expect(explainFor({ field: 'nonsense' }, ALL_ON)).toBeNull();
    expect(explainFor({ topic: 'nonsense' }, ALL_ON)).toBeNull();
    expect(explainFor({}, ALL_ON)).toBeNull();
  });

  it('hides what a switched-off feature needs', () => {
    const needsSwitch = Object.entries(FIELD_GUIDE).find(([, g]) => g.needs);
    if (!needsSwitch) return;
    const [name, guide] = needsSwitch;
    const off = { ...ALL_ON, [guide.needs as string]: false };
    expect(explainFor({ field: name }, off)).toBeNull();
  });

  it('teaches only when asked', () => {
    expect(TEACHING_GUIDE).toMatch(/only when asked/);
    expect(TEACHING_GUIDE).toMatch(/Help me decide:/);
    expect(LEARN_MODE_GUIDE).toMatch(/^Learn mode is on/);
  });
});
