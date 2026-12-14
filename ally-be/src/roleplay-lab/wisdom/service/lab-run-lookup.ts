import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { parseRunRef, runRef } from '../../constants/roleplay-lab.constants';
import { RoleplayLabRun } from '../../entity/roleplay-lab-run.entity';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Who wrote to the wisdom store: a staff member in the admin, or a key's owner through the MCP. */
export interface WisdomWriter {
  userId: number | null;
  keyId: string | null;
}

/** A run by its reference (`LAB-001-R12`, `R12`, `12`) or id, or 404. */
export async function findLabRun(
  runs: Repository<RoleplayLabRun>,
  input: string,
): Promise<RoleplayLabRun> {
  const text = (input ?? '').trim();
  let run: RoleplayLabRun | null = null;
  if (UUID.test(text)) run = await runs.findOneBy({ id: text });
  else {
    const ref = parseRunRef(text);
    if (ref) {
      run = await runs.findOneBy({ runNumber: ref.runNumber });
      if (run && ref.code && run.roleplayCode !== ref.code) run = null;
    }
  }
  if (!run) throw new NotFoundException(`No Lab run "${text}".`);
  return run;
}

export const refOf = (
  run: Pick<RoleplayLabRun, 'roleplayCode' | 'runNumber'>,
) => runRef(run.roleplayCode, run.runNumber);

/** A run's transcript line `seq` said by `speaker`, or 400. */
export function lineOf(
  run: RoleplayLabRun,
  seq: number,
  speaker: 'player' | 'character',
) {
  const line = (run.transcript ?? []).find((l) => l.seq === seq);
  if (!line) throw new BadRequestException(`${refOf(run)} has no line ${seq}.`);
  if (line.speaker !== speaker)
    throw new BadRequestException(
      speaker === 'character'
        ? 'Only the character’s lines can be rated real or not.'
        : 'Only the counselor’s turns can be labelled with behaviours.',
    );
  return line;
}

/** The gate feeling a run's signals name (`trust`), if any. */
export function gateFeelingOf(run: RoleplayLabRun): string | null {
  const progress = (run.signals as Record<string, any> | null)?.progress;
  return typeof progress?.gateFeeling === 'string'
    ? progress.gateFeeling
    : null;
}

/** The ingredient pins in a run's signals (`ING-005@1.0.0`). */
export function pinsOf(run: RoleplayLabRun): string[] {
  const pins = (run.signals as Record<string, any> | null)?.pins;
  return Array.isArray(pins) ? pins.map(String) : [];
}
