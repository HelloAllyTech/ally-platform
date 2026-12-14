import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ROLEPLAY_LAB_LIMITS } from '../../constants/roleplay-lab.constants';
import {
  ListRoleplayLabRunsDto,
  StartRoleplayLabPracticeRunsDto,
} from '../roleplay-lab.dto';

describe('StartRoleplayLabPracticeRunsDto', () => {
  const good = {
    roleplayId: 'arjun-laid-off',
    players: ['listener', 'fixer'],
    runsEach: 2,
    turns: 12,
  };
  const problems = async (body: Record<string, unknown>) => {
    const errors = await validate(
      plainToInstance(StartRoleplayLabPracticeRunsDto, body),
    );
    return errors.map((e) => e.property);
  };

  it('takes the request the tab sends, with or without turns', async () => {
    expect(await problems(good)).toEqual([]);
    expect(await problems({ ...good, turns: undefined })).toEqual([]);
  });

  it.each([
    ['no players', { players: [] }],
    [
      'more players than the worker has',
      {
        players: ['listener', 'warms-up', 'fixer', 'rusher', 'judge', 'coach'],
      },
    ],
    ['a player twice', { players: ['listener', 'listener'] }],
    ['a player that is not a key', { players: ['The listener'] }],
  ])('refuses %s', async (_, over) => {
    expect(await problems({ ...good, ...over })).toEqual(['players']);
  });

  it(`takes 1 to ${ROLEPLAY_LAB_LIMITS.PRACTICE_RUNS_EACH_MAX} runs each`, async () => {
    expect(await problems({ ...good, runsEach: 0 })).toEqual(['runsEach']);
    expect(
      await problems({
        ...good,
        runsEach: ROLEPLAY_LAB_LIMITS.PRACTICE_RUNS_EACH_MAX + 1,
      }),
    ).toEqual(['runsEach']);
    expect(await problems({ ...good, runsEach: 1.5 })).toEqual(['runsEach']);
    expect(await problems({ ...good, runsEach: undefined })).toEqual([
      'runsEach',
    ]);
  });

  it(`takes ${ROLEPLAY_LAB_LIMITS.PRACTICE_TURNS_MIN} to ${ROLEPLAY_LAB_LIMITS.PRACTICE_TURNS_MAX} turns`, async () => {
    expect(await problems({ ...good, turns: 3 })).toEqual(['turns']);
    expect(await problems({ ...good, turns: 21 })).toEqual(['turns']);
    expect(await problems({ ...good, turns: 4 })).toEqual([]);
    expect(await problems({ ...good, turns: 20 })).toEqual([]);
  });

  it('never asks for more runs in one request than the worker queues', () => {
    expect(
      ROLEPLAY_LAB_LIMITS.PRACTICE_PLAYERS_MAX *
        ROLEPLAY_LAB_LIMITS.PRACTICE_RUNS_EACH_MAX,
    ).toBeLessThanOrEqual(ROLEPLAY_LAB_LIMITS.PRACTICE_RUNS_PER_REQUEST_MAX);
  });
});

describe('ListRoleplayLabRunsDto', () => {
  const problems = async (query: Record<string, unknown>) =>
    (await validate(plainToInstance(ListRoleplayLabRunsDto, query))).map(
      (e) => e.property,
    );

  it('takes people, practice or all', async () => {
    for (const players of ['people', 'practice', 'all']) {
      expect(await problems({ players })).toEqual([]);
    }
    expect(await problems({})).toEqual([]);
    expect(await problems({ players: 'bots' })).toEqual(['players']);
  });
});
