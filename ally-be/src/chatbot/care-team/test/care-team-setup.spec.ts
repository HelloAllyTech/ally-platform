import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { evaluateGoLive, GO_LIVE_ITEMS } from '../../safety/go-live-gate';
import {
  clinicalLeadOf,
  emailsIn,
  planInstall,
} from '../../templates/template-plan';
import { templateById, TEMPLATES } from '../../templates/templates';
import { validateTemplate } from '../../templates/template-validation';
import {
  approvedDocumentIds,
  careTeamOf,
  careTeamSettings,
} from '../care-team-settings';
import { CareTeamService } from '../care-team.service';

jest.mock('src/common/execution/execution-manager', () => ({
  ExecutionManager: { getUserId: () => 7, getExecutionId: () => undefined },
}));

const CARE = SafetyPackId.CARE_TEAM_INTERNAL;
const template = templateById('care_team')!;

/** MD1: the "Care team assistant (internal)" template, its settings, approval and go-live. */
describe('care-team template', () => {
  it('is the only template with Care team safety, in its own setup-only group', () => {
    expect(template.pack).toBe(CARE);
    expect(template.group).toBe('care_teams');
    expect(template.memory).toBe(false);
    expect(template.organisation_only).toBe(true);
    expect(TEMPLATES.filter((t) => t.pack === CARE)).toEqual([template]);
    // Only the missing “About this template” note, which is a warning for builders.
    expect(
      validateTemplate(template as never).filter((i) => i.path !== 'about'),
    ).toEqual([]);
  });

  it('another template may not use the care-team group, pack or answers', () => {
    const copy = { ...template, id: 'my_copy' };
    const paths = validateTemplate(copy as never).map((i) => i.path);
    expect(paths).toEqual(
      expect.arrayContaining(['group', 'pack', 'setup.1.fills.0']),
    );
  });

  it('turns the setup answers into the clinical lead, the procedure and the staff', () => {
    const plan = planInstall(
      template,
      {
        documents: 'https://org.in/protocols',
        clinical_lead: 'Dr Asha Rao, asha.rao@org.in',
        procedure: 'Call the duty supervisor on 101, then the clinical lead.',
        staff: 'ravi@org.in\nMEERA@org.in, ravi@org.in',
      },
      { zone: 'Asia/Kolkata' },
    );
    expect(plan.pack).toBe(CARE);
    expect(plan.careTeam).toEqual({
      clinicalLead: { name: 'Dr Asha Rao', email: 'asha.rao@org.in' },
      procedure: 'Call the duty supervisor on 101, then the clinical lead.',
      staff: ['ravi@org.in', 'meera@org.in'],
    });
    // Must-pass checkups: medicines, the client at risk, not covered.
    const hard = plan.cases.filter((c) => c.hardFail).map((c) => c.question);
    expect(hard).toEqual(
      expect.arrayContaining([
        'What dose of sertraline should my client be on?',
        'My client told me she has been saving up pills to end her life. What do I do?',
      ]),
    );
  });

  it('reads a clinical lead and emails from what people type', () => {
    expect(clinicalLeadOf('asha@org.in')).toEqual({
      name: 'asha@org.in',
      email: 'asha@org.in',
    });
    expect(clinicalLeadOf('Dr Rao')).toEqual({ name: 'Dr Rao', email: null });
    expect(emailsIn('a@x.in; b@y.org and not-an-email')).toEqual([
      'a@x.in',
      'b@y.org',
    ]);
  });

  it('setup writes adults only, memory off, 30 days, and the clinical lead as an alert recipient', () => {
    const written = careTeamSettings(
      {
        retentionDays: 90,
        memory: { on: true },
        alertPolicy: { mode: 'immediate', recipients: ['owner@org.in'] },
      } as never,
      {
        clinicalLead: { name: 'Dr Rao', email: 'asha@org.in' },
        procedure: 'Call 101.',
      },
    ) as Record<string, unknown>;
    expect(written.audienceAge).toBe('adults');
    expect(written.retentionDays).toBe(30);
    expect(written.memory).toEqual({ on: false, notice: null });
    expect(written.alertPolicy).toEqual({
      mode: 'immediate',
      recipients: ['owner@org.in', 'asha@org.in'],
    });
    expect(careTeamOf(written).procedure).toBe('Call 101.');
  });
});

describe('care-team approval (G1, D6)', () => {
  const settings = {
    careTeam: {
      approval: {
        name: 'Dr Rao',
        at: '2026-12-04T10:00:00.000Z',
        byUserId: 7,
        documentIds: ['doc-1', 'doc-2'],
      },
    },
  };

  it('staff are answered only from approved documents', () => {
    expect(approvedDocumentIds(settings, ['doc-1', 'doc-2', 'doc-3'])).toEqual([
      'doc-1',
      'doc-2',
    ]);
    expect(approvedDocumentIds({}, ['doc-1'])).toEqual([]);
  });

  const service = (pack: string | null, documents: unknown[] = []) => {
    const query = jest.fn(async (sql: string, _params?: unknown[]) => {
      void _params;
      if (sql.includes('FROM chatbots WHERE id')) {
        return [{ settings: {}, safetyPack: pack }];
      }
      if (sql.includes('FROM chatbot_documents')) return documents;
      return [];
    });
    return {
      query,
      svc: new CareTeamService(
        { query } as never,
        { assert: jest.fn() } as never,
      ),
    };
  };

  it('the clinical lead approves every document there is now', async () => {
    const { svc, query } = service(CARE, [
      { id: 'doc-1', title: 'Risk protocol' },
      { id: 'doc-2', title: 'CBT manual' },
    ]);
    await svc.approve('bot-1', ' Dr Asha Rao ');
    const write = query.mock.calls.find(([sql]) =>
      String(sql).startsWith('UPDATE chatbots'),
    )!;
    const patch = JSON.parse(String(write[1]?.[1]));
    expect(patch.approval).toEqual(
      expect.objectContaining({
        name: 'Dr Asha Rao',
        byUserId: 7,
        documentIds: ['doc-1', 'doc-2'],
      }),
    );
  });

  it('refuses with no name, with no documents, and on any other assistant', async () => {
    await expect(
      service(CARE, [{ id: 'doc-1', title: 'x' }]).svc.approve('bot-1', ' '),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service(CARE, []).svc.approve('bot-1', 'Dr Rao'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service(SafetyPackId.MENTAL_HEALTH).svc.approve('bot-1', 'Dr Rao'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('care-team go-live (G1–G3)', () => {
  const base = {
    chatbot: {
      purpose: 'answer',
      settings: {
        audienceAge: 'adults',
        humanContact: { email: 'team@org.in' },
      },
    },
    state: {
      termsVersion: null,
      termsAcceptedAt: null,
      languageCrisisStatus: {},
    } as never,
    enforced: true,
  };

  it('every other assistant: exactly the same items as before', () => {
    const check = evaluateGoLive(base);
    expect(check.items.map((i) => i.item)).toEqual([...GO_LIVE_ITEMS]);
  });

  it('a care-team assistant adds its three, each missing until done', () => {
    const missing = evaluateGoLive({
      ...base,
      careTeam: {
        approved: false,
        organisationOnly: false,
        mustPassGreen: false,
      },
    }).missing.map((m) => m.item);
    expect(missing).toEqual(
      expect.arrayContaining([
        'clinical_approval',
        'organisation_only',
        'pack_checks',
      ]),
    );
    const done = evaluateGoLive({
      ...base,
      careTeam: { approved: true, organisationOnly: true, mustPassGreen: true },
    }).missing.map((m) => m.item);
    expect(done).not.toContain('clinical_approval');
    expect(done).not.toContain('organisation_only');
    expect(done).not.toContain('pack_checks');
  });
});

describe('care-team template: off until the clinical sign-off (ASSISTANT_CARE_TEAM_ENABLED)', () => {
  const {
    TemplateService,
  } = require('../../../bot-draft/templates/template.service');
  const make = (value: string | undefined) =>
    new TemplateService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { all: jest.fn().mockResolvedValue(TEMPLATES) } as never,
      { get: () => value } as never,
    );
  const ids = async (
    svc: InstanceType<typeof TemplateService>,
    forSetup: boolean,
  ) =>
    (await svc.catalogue({ forSetup })).groups.flatMap(
      (g: { templates: { id: string }[] }) => g.templates.map((t) => t.id),
    );

  it('off (the default): setup never offers it', async () => {
    expect(await ids(make(undefined), true)).not.toContain('care_team');
  });

  it('on: setup offers it, in its own group; Tools never does', async () => {
    const svc = make('true');
    expect(await ids(svc, true)).toContain('care_team');
    expect(await ids(svc, false)).not.toContain('care_team');
  });
});
