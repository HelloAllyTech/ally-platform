import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Competency } from 'src/learn/entity/competency.entity';
import { Scenarios } from 'src/learn/entity/scenarios.entity';
import { Gender } from 'src/learn/enum/gender.enum';
import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';
import { UpdateScenarioDto } from 'src/learn/dto/update-scenario.dto';
import { ScenarioService } from 'src/learn/service/scenario.service';
import { ScenarioStatus } from 'src/learn/type/scenario.type';
import { LoggerService } from 'src/logger/logger.service';
import { RoleplayLabService } from 'src/roleplay-lab/service/roleplay-lab.service';
import { RoleplayLabHandover } from 'src/roleplay-lab/type/roleplay-lab.types';
import { RoleplayLabReleaseEvent } from '../entity/roleplay-lab-release-event.entity';
import { RoleplayLabRelease } from '../entity/roleplay-lab-release.entity';
import { RoleplayLabAvailabilityService } from './roleplay-lab-availability.service';
import { RoleplayLabCoverService } from './roleplay-lab-cover.service';
import {
  competencyNamesFor,
  pickLanguageVoices,
  VoicedCatalogLanguage,
} from './lab-convert-mapping';

/** What the admin screens show about a released Lab roleplay, before and after it is converted. */
/** CreateScenarioDto.characterProfileText's @MaxLength. */
const MAX_BACKSTORY_CHARS = 2500;

/** The Lab voice's gender as a Studio gender; none when the Lab records none we know. */
const genderFrom = (gender?: string | null): Gender | undefined => {
  const value = (gender ?? '').toLowerCase();
  if (value === 'male') return Gender.MALE;
  if (value === 'female') return Gender.FEMALE;
  if (value === 'non-binary') return Gender.NON_BINARY;
  return undefined;
};

export interface LabRoleplayDetails {
  scenarioId: number;
  roleplayId: string;
  code: string | null;
  version: string;
  status: RoleplayLabRelease['status'];
  title: string;
  summary: string;
  /** What the learner knows before the call. */
  brief: string;
  setting: string;
  character: string;
  about: string;
  openingLine: string;
  languages: string[];
  focusSkills: { code: string; competency: string | null }[];
  voice: RoleplayLabHandover['voice'];
}

/**
 * Turning a released Lab roleplay into a normal Studio roleplay, so the Roleplay Agent can keep
 * building it. The Lab hands over the character's first-turn prompt, opening line, voice, skills
 * and languages (the worker's `/roleplays/{id}/handover`); they become the scenario's role
 * instruction, opening dialogue, language voices and competencies, through the same
 * `updateScenario` a published version replays. The scenario stays ACTIVE (learners keep it),
 * its engine becomes SIMULATION, and its release is marked `converted`, so the Lab can no longer
 * send or withdraw it and its sessions start through the normal pipeline.
 */
@Injectable()
export class RoleplayLabConvertService {
  private readonly logger = new LoggerService(RoleplayLabConvertService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(RoleplayLabRelease)
    private readonly releases: Repository<RoleplayLabRelease>,
    @InjectRepository(Scenarios)
    private readonly scenarios: Repository<Scenarios>,
    @InjectRepository(Competency)
    private readonly competencies: Repository<Competency>,
    private readonly lab: RoleplayLabService,
    private readonly scenarioService: ScenarioService,
    private readonly availability: RoleplayLabAvailabilityService,
    private readonly covers: RoleplayLabCoverService,
  ) {}

  /** The Lab roleplay behind a released scenario, as the view and edit pages show it. */
  async details(scenarioId: number): Promise<LabRoleplayDetails> {
    const release = await this.requireRelease(scenarioId);
    const handover = await this.lab.handover(release.roleplayId);
    const matched = await this.matchCompetencies(handover.focusSkills);
    return {
      scenarioId,
      roleplayId: release.roleplayId,
      code: handover.code ?? release.roleplayCode,
      version: handover.version,
      status: release.status,
      title: handover.title,
      summary: handover.summary,
      brief: handover.brief,
      setting: handover.setting,
      character: handover.character,
      about: handover.about,
      openingLine: handover.openingLine,
      languages: handover.languages,
      focusSkills: handover.focusSkills.map((code) => ({
        code,
        competency: matched.byCode.get(code)?.name ?? null,
      })),
      voice: handover.voice,
    };
  }

  async convert(
    actorId: number,
    scenarioId: number,
  ): Promise<{ scenarioId: number }> {
    const release = await this.requireRelease(scenarioId);
    const scenario = await this.scenarios.findOne({
      where: { id: scenarioId },
    });
    if (!scenario) throw new NotFoundException('Roleplay not found');
    if (
      release.status === 'converted' ||
      scenario.engine !== ScenarioEngine.ROLEPLAY_LAB
    ) {
      throw new ConflictException(
        'This roleplay is already a normal roleplay.',
      );
    }
    if (release.status !== 'released') {
      throw new ConflictException(
        'This roleplay was withdrawn from the Lab. Send it again from the Lab before changing it.',
      );
    }
    const handover = await this.lab.handover(release.roleplayId);

    const catalog =
      ((await this.scenarioService.getScenarioVoiceLanguagesForAdmin(
        true,
        true,
      )) ?? []) as VoicedCatalogLanguage[];
    const languageVoices = pickLanguageVoices(
      handover.languages,
      catalog,
      handover.voice?.gender,
      handover.chosenVoiceId,
    );
    if (!Object.keys(languageVoices).length) {
      throw new BadRequestException(
        "None of this roleplay's languages has an active voice. Add a voice under Voices, then try again.",
      );
    }
    const matched = await this.matchCompetencies(handover.focusSkills);
    if (!matched.ids.length) {
      throw new BadRequestException(
        "None of this roleplay's skills matches a competency in the library, so it can't be scored as a normal roleplay.",
      );
    }

    const dto: UpdateScenarioDto = {
      status: ScenarioStatus.ACTIVE,
      title: scenario.title || handover.title,
      description: scenario.description || handover.summary,
      prompt: handover.instructions,
      name: handover.character,
      ...(ageFrom(handover.about) ? { age: ageFrom(handover.about) } : {}),
      ...(genderFrom(handover.voice?.gender)
        ? { gender: genderFrom(handover.voice?.gender) }
        : {}),
      // CreateScenarioDto's @MaxLength(2500): a longer one would fail every later Studio save.
      characterProfileText: (handover.about ?? '').slice(
        0,
        MAX_BACKSTORY_CHARS,
      ),
      agentBuilderDescription: handover.brief,
      openingStatements: [handover.openingLine],
      languageVoices,
      competencyId: matched.ids[0],
      competencyIds: matched.ids,
      feedbackTabs: scenario.metadata?.feedbackTabs,
    } as UpdateScenarioDto;

    // The engine flips first: updateScenario refuses a Lab shell. If anything after that fails,
    // the row goes back to a Lab roleplay exactly as it was (its engine and metadata): a Lab
    // roleplay plays from its release and the Lab's code, so any fields already written are
    // inert, and trying again writes them afresh.
    const before = {
      engine: ScenarioEngine.ROLEPLAY_LAB,
      metadata: scenario.metadata,
    };
    // Claimed atomically: of two conversions at once, only one flips the engine.
    const claimed = await this.scenarios.update(
      { id: scenarioId, engine: ScenarioEngine.ROLEPLAY_LAB },
      { engine: ScenarioEngine.SIMULATION },
    );
    if (!claimed.affected) {
      throw new ConflictException(
        'This roleplay is already a normal roleplay.',
      );
    }
    try {
      await this.scenarioService.updateScenario(scenarioId, dto, actorId);
      await this.dataSource.transaction(async (manager) => {
        const fresh = await manager
          .getRepository(Scenarios)
          .findOne({ where: { id: scenarioId } });
        const metadata = { ...(fresh?.metadata ?? {}) };
        delete metadata.labRoleplay;
        metadata.convertedFromLab = {
          roleplayId: release.roleplayId,
          code: handover.code ?? release.roleplayCode,
          version: handover.version,
          convertedAt: new Date().toISOString(),
          convertedBy: actorId,
        };
        await manager.getRepository(Scenarios).update(scenarioId, { metadata });
        // Only from released: a Lab withdraw that landed meanwhile wins, and this is undone.
        const marked = await manager
          .getRepository(RoleplayLabRelease)
          .update(
            { id: release.id, status: 'released' },
            { status: 'converted' },
          );
        if (!marked.affected) {
          throw new ConflictException(
            'This roleplay was changed in the Lab while it was being converted. Try again.',
          );
        }
        await manager.getRepository(RoleplayLabReleaseEvent).save(
          manager.getRepository(RoleplayLabReleaseEvent).create({
            scenarioId,
            roleplayId: release.roleplayId,
            action: 'converted',
            actorId,
            tenantId: null,
            detail: {
              version: handover.version,
              languages: Object.keys(languageVoices),
              competencyIds: matched.ids,
            },
          }),
        );
      });
    } catch (error) {
      await this.scenarios
        .update(scenarioId, before as any)
        .catch((undo) =>
          this.logger.error(
            `[LAB_CONVERT] scenario ${scenarioId}: could not put the Lab roleplay back`,
            undo,
          ),
        );
      this.logger.warn(
        `[LAB_CONVERT] scenario ${scenarioId} (${release.roleplayId}) not converted, put back as a Lab roleplay: ${(error as Error).message}`,
      );
      throw error;
    }
    await this.availability.forget().catch(() => undefined);
    // One sent before covers came from the Lab has none: its portrait becomes the cover.
    // A cover it already has (the Lab's, or one picked in Studio) is kept.
    if (!scenario.coverImageUrl) {
      await this.covers.sync(scenarioId, release.roleplayId, handover.version);
    }
    this.logger.info(
      `[LAB_CONVERT] scenario ${scenarioId} (${release.roleplayId}) is now a normal roleplay, by user ${actorId}`,
    );
    return { scenarioId };
  }

  private async requireRelease(
    scenarioId: number,
  ): Promise<RoleplayLabRelease> {
    const release = await this.releases.findOne({ where: { scenarioId } });
    if (!release)
      throw new NotFoundException('This roleplay did not come from the Lab.');
    return release;
  }

  private async matchCompetencies(codes: string[]): Promise<{
    ids: string[];
    byCode: Map<string, Competency>;
  }> {
    const wanted = codes.flatMap((code) =>
      competencyNamesFor(code).map((name) => ({ code, name })),
    );
    const byCode = new Map<string, Competency>();
    if (!wanted.length) return { ids: [], byCode };
    const rows = await this.competencies
      .createQueryBuilder('c')
      .where('LOWER(c.name) IN (:...names)', {
        names: [...new Set(wanted.map((w) => w.name.toLowerCase()))],
      })
      .andWhere('c.isCustom = false')
      .getMany();
    const byName = new Map(rows.map((row) => [row.name.toLowerCase(), row]));
    for (const { code, name } of wanted) {
      const row = byName.get(name.toLowerCase());
      if (row && !byCode.has(code)) byCode.set(code, row);
    }
    const ids = [
      ...new Set(codes.map((code) => byCode.get(code)?.id).filter(Boolean)),
    ] as string[];
    return { ids, byCode };
  }
}

/** "a 34-year-old software engineer" → 34. */
export const ageFrom = (about: string): number | undefined => {
  const match = /\b(\d{1,2})-year-old\b/.exec(about ?? '');
  const age = match ? Number(match[1]) : NaN;
  return age >= 5 && age <= 99 ? age : undefined;
};
