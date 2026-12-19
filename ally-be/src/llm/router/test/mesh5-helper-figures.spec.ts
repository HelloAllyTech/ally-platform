import {
  HELPER_MEASURED_MIN_CALLS,
  helperAddsS,
  helperFigures,
} from '../recipe/recipe-view.service';

/**
 * MESH5 browser check: the helpers card showed each helper's time budget and a ceiling price,
 * about 10 times what the call log measured. With enough calls it shows the measured figures.
 */
describe('MESH5: a helper’s seconds and cost on the card', () => {
  const tone = {
    job: 'helper-tone',
    model: 'gpt-5.4-mini',
    calls: HELPER_MEASURED_MIN_CALLS,
    ms: 1072,
    micros: 337.4,
  };

  it('uses the call log once its model has enough calls (OpenRouter id or served id)', () => {
    expect(helperFigures('tone', 'openai/gpt-5.4-mini', [tone], 3600)).toEqual({
      addsS: 1,
      costPerReplyMicros: 337,
    });
  });

  it('keeps the ceilings with too few calls, or calls on another model', () => {
    const ceiling = { addsS: helperAddsS('tone'), costPerReplyMicros: 3600 };
    expect(
      helperFigures(
        'tone',
        'openai/gpt-5.4-mini',
        [{ ...tone, calls: 3 }],
        3600,
      ),
    ).toEqual(ceiling);
    expect(
      helperFigures(
        'tone',
        'openai/gpt-5.4-mini',
        [{ ...tone, model: 'gpt-4o-mini' }],
        3600,
      ),
    ).toEqual(ceiling);
  });

  it('a summary never adds to the person’s wait', () => {
    expect(
      helperFigures(
        'summarise',
        'gpt-5.4-mini',
        [{ ...tone, job: 'helper-summarise', ms: 4000 }],
        3600,
      ).addsS,
    ).toBe(0);
  });
});
