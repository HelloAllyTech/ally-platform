import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  OWNER_DECISION_STORE,
  type OwnerDecisionStorePort,
} from '../owner-decisions/owner-decisions.store';
import {
  cleanMeasurement,
  cleanMetric,
  istToday,
  METRIC_LIMITS,
  MetricRuleError,
  type HubMetric,
  type MetricInput,
} from './metrics.rules';
import { HubMetricReadingsService } from './metric-readings.service';
import { METRICS_STORE, type MetricsStorePort } from './metrics.store';

const GONE = 'That metric is no longer on the list.';

/**
 * 12-29 (owner): the metrics a PRD may promise to move. Everyone in the Hub reads them; only a
 * product owner changes them, as they say what gets built. Each value is kept, so a PRD's "from" is
 * one we measured.
 */
@Injectable()
export class HubMetricsService {
  constructor(
    @Inject(METRICS_STORE) private readonly store: MetricsStorePort,
    @Inject(OWNER_DECISION_STORE)
    private readonly decisions: Pick<OwnerDecisionStorePort, 'ownerIds'>,
    private readonly readings: HubMetricReadingsService,
  ) {}

  current(): Promise<HubMetric[]> {
    return this.store.current();
  }

  async list(userId: number) {
    const metrics = await this.store.current();
    const ids = metrics.map((m) => m.id);
    const [values, reads] = await Promise.all([
      this.store.values(ids),
      this.store.readStates(ids),
    ]);
    return {
      canEdit: await this.canEdit(userId),
      metrics: metrics.map((m) => ({
        ...m,
        reading: reads.get(m.id)?.reading ?? null,
        readProblem: reads.get(m.id)?.readProblem ?? null,
        values: values.get(m.id) ?? [],
      })),
    };
  }

  async add(
    userId: number,
    input: MetricInput & { value?: number; measuredOn?: string },
  ) {
    await this.assertEdit(userId);
    const metric = this.checked(() => cleanMetric(input, true));
    const first =
      input.value == null
        ? null
        : this.checked(() =>
            cleanMeasurement(input.value, input.measuredOn, istToday()),
          );
    const current = await this.store.current();
    if (current.length >= METRIC_LIMITS.CURRENT_MAX)
      throw new ConflictException('That is enough metrics. Remove one first.');
    if (
      current.some((m) => m.name.toLowerCase() === metric.name!.toLowerCase())
    )
      throw new ConflictException('A metric with that name is on the list.');
    const id = await this.store.insert(metric, userId);
    if (first) await this.store.addValue(id, first, userId);
    if (metric.reading) await this.readings.read(id, metric.reading);
    return this.list(userId);
  }

  async change(userId: number, id: string, input: MetricInput) {
    await this.assertEdit(userId);
    const metric = this.checked(() => cleanMetric(input, false));
    if (!(await this.store.update(id, metric)))
      throw new NotFoundException(GONE);
    // Its first value at once, so whoever set it sees that it works.
    if (metric.reading) await this.readings.read(id, metric.reading);
    return this.list(userId);
  }

  async measure(
    userId: number,
    id: string,
    input: { value?: number; measuredOn?: string },
  ) {
    await this.assertEdit(userId);
    const v = this.checked(() =>
      cleanMeasurement(input.value, input.measuredOn, istToday()),
    );
    if (!(await this.store.addValue(id, v, userId)))
      throw new NotFoundException(GONE);
    return this.list(userId);
  }

  /** Kept with its values, so PRDs that named it still read; nothing new is built on it. */
  async remove(userId: number, id: string) {
    await this.assertEdit(userId);
    if (!(await this.store.archive(id))) throw new NotFoundException(GONE);
    return this.list(userId);
  }

  private checked<T>(fn: () => T): T {
    try {
      return fn();
    } catch (e) {
      if (e instanceof MetricRuleError)
        throw new BadRequestException(e.message);
      throw e;
    }
  }

  private async canEdit(userId: number) {
    return (await this.decisions.ownerIds()).includes(userId);
  }

  private async assertEdit(userId: number) {
    if (!(await this.canEdit(userId)))
      throw new ForbiddenException(
        'Only a product owner can change the metrics.',
      );
  }
}
