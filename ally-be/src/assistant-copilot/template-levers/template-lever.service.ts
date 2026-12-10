import { Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { TemplateAdminService } from 'src/bot-draft/templates/template-admin.service';
import { TemplateService } from 'src/bot-draft/templates/template.service';
import {
  TEMPLATE_LEVERS,
  alreadySet,
  templateLeverPlan,
  untouched,
  type TemplateLeverInstall,
  type TemplateLeverOutcome,
  type TemplateLevers,
} from 'src/chatbot/templates/template-levers';
import { LoggerService } from 'src/logger/logger.service';
import { ChangeActor, ChangeOrigin } from '../enum/assistant-copilot.enum';
import { leverEntry } from '../levers/lever-catalogue';
import { isLever } from '../levers/lever.types';
import { ConfigRegistryService } from '../service/config-registry.service';

/** The registry's refusal, in its own words. */
const messageOf = (error: unknown): string => {
  const response = (error as { getResponse?: () => unknown }).getResponse?.();
  if (response && typeof response === 'object' && 'message' in response) {
    const message = (response as { message: unknown }).message;
    if (typeof message === 'string') return message;
  }
  return error instanceof Error ? error.message : 'It was refused.';
};

/**
 * Good Bots: a template's lever presets (`chatbot/templates/template-levers.ts`), written and read
 * through the config registry, so a preset meets every check a builder's own change meets: the
 * value's parse, the role and Author rules, the success measure's fit, the pack's start notice,
 * the platform's switches. A refusal is reported, never forced.
 *
 * Registered with the template services on start (they can't import this module: it imports
 * theirs), as the go-live gate's Apply check is.
 */
@Injectable()
export class TemplateLeverService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    TemplateLeverService.name,
  );

  constructor(
    private readonly registry: ConfigRegistryService,
    @Optional() private readonly templates?: TemplateService,
    @Optional() private readonly admin?: TemplateAdminService,
  ) {}

  onModuleInit(): void {
    this.templates?.registerLeverPresets((install) => this.apply(install));
    this.admin?.registerLeverReader((chatbotId) => this.read(chatbotId));
  }

  /**
   * In setup, every live preset is written (the person chose the template for a new bot; each
   * write is in the History with its Undo). On a bot that exists, nothing it has is replaced: a
   * preset is written only where the bot still has its starting value, and a lever that asks first
   * is offered back, not written.
   */
  async apply({
    chatbotId,
    template,
    userId,
    setup,
    name,
  }: TemplateLeverInstall): Promise<TemplateLeverOutcome> {
    const { writes, later } = templateLeverPlan(template, name);
    const outcome: TemplateLeverOutcome = {
      applied: [],
      same: [],
      kept: [],
      toConfirm: [],
      refused: [],
      later,
    };
    for (const w of writes) {
      const one = { key: w.key, label: w.label };
      try {
        const { value: current } = await this.registry.read(chatbotId, w.field);
        if (alreadySet(current, w.value)) {
          outcome.same.push(one);
          continue;
        }
        // Good Bots phase 5: on a bot whose people include under-18s, only its owner turns an age
        // check on, so the preset is offered, never written, even in setup.
        if (
          (!setup && w.asksFirst) ||
          (w.key === 'age_check' &&
            (await this.servesMinors(chatbotId, template, w.value)))
        ) {
          outcome.toConfirm.push({ ...one, field: w.field, value: w.value });
          continue;
        }
        if (!setup && !untouched(w.key, current)) {
          outcome.kept.push(one);
          continue;
        }
        await this.registry.write(chatbotId, w.field, w.value, {
          actor: ChangeActor.PERSON,
          origin: ChangeOrigin.FORM,
          userId,
          // In setup the person's choice of the template is the click a confirm-first lever needs.
          ...(w.asksFirst ? { confirmedBy: 'form' as const } : {}),
          summary: `${w.label}: set by the ${template.name} template`,
        });
        outcome.applied.push(one);
      } catch (error) {
        outcome.refused.push({ ...one, message: messageOf(error) });
      }
    }
    if (outcome.refused.length) {
      this.logger.warn(
        `Template ${template.id} on ${chatbotId}: presets refused: ${outcome.refused
          .map((r) => `${r.key} (${r.message})`)
          .join('; ')}`,
      );
    }
    return outcome;
  }

  /** An age check this preset turns on, on a bot (as the template leaves it) that serves under-18s. */
  private async servesMinors(
    chatbotId: string,
    template: TemplateLeverInstall['template'],
    value: unknown,
  ): Promise<boolean> {
    if ((value as { on?: unknown } | null)?.on !== true) return false;
    const preset = template.levers?.audience_age;
    const audience =
      preset !== undefined
        ? preset
        : (await this.registry.read(chatbotId, 'audienceAge')).value;
    return audience === 'includes_minors';
  }

  /** A bot's values for the levers a template may preset, live ones only, read as a builder sees them. */
  async read(chatbotId: string): Promise<TemplateLevers> {
    const out: TemplateLevers = {};
    for (const key of TEMPLATE_LEVERS) {
      const entry = leverEntry(key);
      if (!entry || !isLever(entry) || entry.status.kind !== 'live') continue;
      const [field] = entry.status.fields;
      if (!field) continue;
      try {
        out[key] = (await this.registry.read(chatbotId, field)).value;
      } catch {
        // A field this bot can't have (behind a switch that is off) is simply not copied.
      }
    }
    return out;
  }
}
