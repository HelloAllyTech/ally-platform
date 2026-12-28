import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  DEFAULT_DEFINITIONS,
  type DefinitionsFor,
  definitionsText,
  type HubDefinitions,
} from './definitions.rules';

export interface HubDefinitionsRead {
  /** The version of How things get decided they come from (null: nothing saved there yet). */
  version: number | null;
  text: string;
  /** The same words one by one, for a check that asks about one of them. */
  words: HubDefinitions['words'];
}

/**
 * The definitions an agent is given when its job starts (12-23), with the version they come from.
 * An idea keeps the version its interview started with; everything else uses the current one.
 */
@Injectable()
export class HubDefinitionsService {
  constructor(private readonly db: DataSource) {}

  async current(part: DefinitionsFor): Promise<HubDefinitionsRead> {
    return this.read(
      part,
      `SELECT "version", "definitions" FROM "product_hub_decision_rules" WHERE "isCurrent"`,
      [],
    );
  }

  /** An idea from before definitions existed gets the first ones saved, so its never change. */
  async forIdea(
    ideaId: string,
    part: DefinitionsFor,
  ): Promise<HubDefinitionsRead> {
    return this.read(
      part,
      `SELECT r."version", r."definitions" FROM "product_hub_decision_rules" r
        WHERE r."definitions" IS NOT NULL
        ORDER BY (r."version" = (SELECT i."rulesVersion" FROM "product_hub_ideas" i WHERE i."id" = $1))
                 DESC NULLS LAST, r."version"
        LIMIT 1`,
      [ideaId],
    );
  }

  private async read(
    part: DefinitionsFor,
    sql: string,
    params: unknown[],
  ): Promise<HubDefinitionsRead> {
    const [row]: { version: number; definitions: HubDefinitions | null }[] =
      await this.db.query(sql, params);
    const definitions = row?.definitions ?? DEFAULT_DEFINITIONS;
    return {
      version: row?.version ?? null,
      text: definitionsText(definitions, part),
      words: definitions.words,
    };
  }
}
