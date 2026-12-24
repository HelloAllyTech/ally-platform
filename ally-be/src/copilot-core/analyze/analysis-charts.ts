import { Injectable, Optional } from '@nestjs/common';
import { RedisService } from 'src/redis/service/redis.service';

/** How long a chart waits for its answer to be shown. */
export const CHART_TTL_S = 30 * 60;
const KEY = 'copilot:analysis-chart:';
const REF = /^[A-Za-z0-9:_-]{1,140}$/;

/**
 * AF3-X: a chart's SVG never goes through the model's path (it is large and the model needs only
 * its rows). The gateway keeps it here under the run's ref; the relay takes it when it shows the
 * answer. Without Redis (a unit test), a map in memory.
 *
 * AF3-M: everything is kept under the bot whose thread ran it (`owner`) and read back only for
 * that bot, so a ref from one bot's answer never opens in another bot's thread.
 */
@Injectable()
export class AnalysisChartStore {
  private readonly local = new Map<string, { svg: string; until: number }>();

  constructor(@Optional() private readonly redis?: RedisService) {}

  async keep(owner: string, ref: string, svg: string): Promise<void> {
    const key = keyOf(owner, ref);
    if (!key) return;
    if (this.redis) await this.redis.set(KEY + key, svg, CHART_TTL_S);
    else this.local.set(key, { svg, until: Date.now() + CHART_TTL_S * 1000 });
  }

  /** Step 5: an output table's unmasked rows, under `table:<ref>`. */
  async keepTable(
    owner: string,
    ref: string,
    table: { columns: string[]; rows: unknown[][] },
  ): Promise<void> {
    await this.keep(owner, `table:${ref}`, JSON.stringify(table));
  }

  async table(
    owner: string,
    ref: string,
  ): Promise<{ columns: string[]; rows: unknown[][] } | null> {
    const raw = await this.get(owner, `table:${ref}`);
    if (!raw) return null;
    try {
      const t = JSON.parse(raw);
      return Array.isArray(t?.columns) && Array.isArray(t?.rows) ? t : null;
    } catch {
      return null;
    }
  }

  async get(owner: string, ref: string): Promise<string | null> {
    const key = keyOf(owner, ref);
    if (!key) return null;
    if (this.redis) return this.redis.get(KEY + key);
    const got = this.local.get(key);
    return got && got.until > Date.now() ? got.svg : null;
  }
}

const OWNER = /^[A-Za-z0-9-]{1,64}$/;

/** `<bot>:<ref>`, or null when either is not a plain id. */
function keyOf(owner: string, ref: string): string | null {
  if (!OWNER.test(owner) || !REF.test(ref)) return null;
  return `${owner}:${ref}`;
}
