import { Injectable, Optional } from '@nestjs/common';
import { RedisService } from 'src/redis/service/redis.service';

/** How long a chart waits for its answer to be shown. */
export const CHART_TTL_S = 30 * 60;
const KEY = 'copilot:analysis-chart:';
const REF = /^[A-Za-z0-9:_-]{1,120}$/;

/**
 * AF3-X: a chart's SVG never goes through the model's path (it is large and the model needs only
 * its rows). The gateway keeps it here under the run's ref; the relay takes it when it shows the
 * answer. Without Redis (a unit test), a map in memory.
 */
@Injectable()
export class AnalysisChartStore {
  private readonly local = new Map<string, { svg: string; until: number }>();

  constructor(@Optional() private readonly redis?: RedisService) {}

  async keep(ref: string, svg: string): Promise<void> {
    if (!REF.test(ref)) return;
    if (this.redis) await this.redis.set(KEY + ref, svg, CHART_TTL_S);
    else this.local.set(ref, { svg, until: Date.now() + CHART_TTL_S * 1000 });
  }

  async get(ref: string): Promise<string | null> {
    if (!REF.test(ref)) return null;
    if (this.redis) return this.redis.get(KEY + ref);
    const got = this.local.get(ref);
    return got && got.until > Date.now() ? got.svg : null;
  }
}
