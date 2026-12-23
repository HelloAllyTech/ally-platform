import { Injectable } from '@nestjs/common';
import { GlobalSettingsRepository } from '../../settings/repository/global-settings.repository';
import {
  SWITCH_CATALOGUE,
  SWITCH_GROUP_TITLES,
  SwitchGroup,
  SwitchRow,
  envSwitchState,
} from './switch-catalogue';

export interface SwitchState extends SwitchRow {
  /** The switch's state in this environment, read now. */
  on: boolean;
}

export interface SwitchGroupView {
  group: SwitchGroup;
  title: string;
  switches: SwitchState[];
}

/**
 * FX21 (TA-9): every switch and its state here, for the Launch page. Server switches read the
 * environment; the two database switches read their `global_settings` row (a missing
 * `assistant_credits` row means on, as the credits gate reads it).
 */
@Injectable()
export class SwitchStatesService {
  constructor(private readonly settings: GlobalSettingsRepository) {}

  async list(
    env: Record<string, string | undefined> = process.env,
  ): Promise<SwitchGroupView[]> {
    const db = await this.dbStates();
    const groups = new Map<SwitchGroup, SwitchState[]>();
    for (const row of SWITCH_CATALOGUE) {
      const on =
        row.how === 'db'
          ? (db[row.name] ?? row.defaultOn)
          : envSwitchState(row, env);
      const list = groups.get(row.group) ?? [];
      list.push({ ...row, on });
      groups.set(row.group, list);
    }
    return [...groups.entries()].map(([group, switches]) => ({
      group,
      title: SWITCH_GROUP_TITLES[group],
      switches,
    }));
  }

  private async dbStates(): Promise<Record<string, boolean>> {
    const rows = await this.settings.find({
      where: [{ name: 'assistant_credits' }, { name: 'whatsapp_bot' }],
    });
    const value = (name: string) =>
      (rows.find((r) => r.name === name)?.value ?? null) as Record<
        string,
        unknown
      > | null;
    const credits = value('assistant_credits');
    const whatsapp = value('whatsapp_bot');
    return {
      'assistant_credits (enforcement, warningEmails)':
        credits === null ? true : credits.enforcement !== false,
      'whatsapp_bot (enabled)': whatsapp?.enabled === true,
    };
  }
}
