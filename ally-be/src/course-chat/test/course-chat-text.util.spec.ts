import { TrackItemType } from 'src/track/type/track.type';
import {
  COURSE_CHAT_ITEM_TEXT_MAX,
  learnerSafeItemText,
  plainTextOf,
} from '../util/course-chat-text.util';

const item = (type: TrackItemType, content: unknown, description = '') =>
  ({ type, content, description, title: 'T' }) as never;

describe('plainTextOf', () => {
  it('drops tags and scripts, keeps paragraphs apart, restores entities', () => {
    expect(
      plainTextOf(
        '<h2>Title</h2><p>One &amp; two&nbsp;three</p><script>alert(1)</script><ul><li>a</li><li>b</li></ul>',
      ),
    ).toBe('Title\nOne & two three\na\nb');
  });
});

describe('learnerSafeItemText', () => {
  it('reads an article body and takeaways, never its questions', () => {
    const text = learnerSafeItemText(
      item(TrackItemType.ARTICLE, {
        html: '<p>Reflect before you advise.</p>',
        takeaways: ['Name the emotion'],
        questions: [{ prompt: 'SECRET QUESTION', correctOptionId: 'SECRET' }],
      }),
    );
    expect(text).toContain('Reflect before you advise.');
    expect(text).toContain('- Name the emotion');
    expect(text).not.toContain('SECRET');
  });

  it('reads a journal prompts', () => {
    expect(
      learnerSafeItemText(
        item(TrackItemType.JOURNAL, { prompts: [{ prompt: 'What came up?' }] }),
      ),
    ).toContain('Reflection prompt: What came up?');
  });

  it.each([
    TrackItemType.QUIZ,
    TrackItemType.BUCKET_SORT,
    TrackItemType.BRANCHING_SCENARIO,
    TrackItemType.ANNOTATED_ARTIFACT,
    TrackItemType.GAME,
    TrackItemType.VIDEO,
    TrackItemType.ROLEPLAY,
    TrackItemType.CASE,
  ])(
    'gives only the description for %s, whatever its content holds',
    (type) => {
      const text = learnerSafeItemText(
        item(
          type,
          {
            html: 'ANSWER',
            questions: [{ prompt: 'ANSWER', correctOptionIds: ['ANSWER'] }],
            prompts: [{ prompt: 'ANSWER' }],
            takeaways: ['ANSWER'],
            buckets: [{ label: 'ANSWER' }],
          },
          'A short check.',
        ),
      );
      expect(text).toBe('A short check.');
    },
  );

  it('caps what one answer may read', () => {
    const text = learnerSafeItemText(
      item(TrackItemType.ARTICLE, { html: `<p>${'word '.repeat(5000)}</p>` }),
    );
    expect(text.length).toBe(COURSE_CHAT_ITEM_TEXT_MAX);
    expect(text.endsWith('…')).toBe(true);
  });
});
