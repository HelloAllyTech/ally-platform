import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

/**
 * 12-30 (owner): the Hub agent does the PM Agent's work. True while Product Hub › Settings › Agent
 * says so **and** the Hub agent is on, so switching the Hub agent off never leaves nobody looking.
 *
 * While true, the PM Agent starts nothing: no daily run, Run now, Revise now or lessons. What it
 * already made goes on: cards can be decided, accepted ones are filed and followed. Its settings are
 * untouched, so switching back brings it back as it was. Read at each use, so it needs no restart.
 */
@Injectable()
export class PmAgentTakeoverService {
  constructor(private readonly db: DataSource) {}

  async active(): Promise<boolean> {
    const rows: { on: boolean | null }[] = await this.db.query(
      `SELECT ("hubAgent"->>'enabled' = 'true' AND "hubAgent"->>'runsPmJobs' = 'true') AS "on"
         FROM "product_hub_settings" WHERE "id" = 1`,
    );
    return rows?.[0]?.on === true;
  }
}
