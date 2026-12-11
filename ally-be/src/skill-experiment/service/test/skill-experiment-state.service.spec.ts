import { SkillExperimentStateService } from '../skill-experiment-state.service';
import { SkillExperimentStatus } from '../../enum/skill-experiment.enum';

/** A query builder that records the conditions it was given. */
function queryBuilder(affected = 1) {
  const qb: any = {};
  for (const step of ['update', 'set', 'where', 'andWhere']) {
    qb[step] = jest.fn(() => qb);
  }
  qb.execute = jest.fn(async () => ({ affected }));
  return qb;
}

function service(qb: any) {
  return new SkillExperimentStateService(
    { createQueryBuilder: jest.fn(() => qb) } as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );
}

const EXPERIMENT = { id: 'exp-1', run: 2 };
const TESTING = [SkillExperimentStatus.TESTING];

describe('SkillExperimentStateService.guardedUpdate', () => {
  it('checks only status and run when no challenger is given', async () => {
    const qb = queryBuilder();
    await service(qb).guardedUpdate(EXPERIMENT, TESTING, {
      consecutiveLosses: 1,
    });
    expect(qb.where).toHaveBeenCalledWith('id = :id', { id: 'exp-1' });
    expect(qb.andWhere.mock.calls).toEqual([
      ['status IN (:...from)', { from: TESTING }],
      ['run = :run', { run: 2 }],
    ]);
  });

  it('requires an empty challenger slot when given null', async () => {
    const qb = queryBuilder();
    await service(qb).guardedUpdate(
      EXPERIMENT,
      TESTING,
      { challengerVariantId: 'v-3' },
      null,
    );
    expect(qb.andWhere).toHaveBeenLastCalledWith(
      '"challengerVariantId" IS NULL',
    );
  });

  it('requires the slot to still hold the given challenger', async () => {
    const qb = queryBuilder();
    await service(qb).guardedUpdate(
      EXPERIMENT,
      TESTING,
      { challengerVariantId: null },
      'v-1',
    );
    expect(qb.andWhere).toHaveBeenLastCalledWith(
      '"challengerVariantId" = :challenger',
      { challenger: 'v-1' },
    );
  });

  it('reports that nothing applied when no row matched', async () => {
    const qb = queryBuilder(0);
    await expect(
      service(qb).guardedUpdate(
        EXPERIMENT,
        TESTING,
        { challengerVariantId: 'v-3' },
        null,
      ),
    ).resolves.toBe(false);
  });
});
