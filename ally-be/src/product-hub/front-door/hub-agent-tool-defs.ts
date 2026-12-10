import { HUB_SOURCE_TOOL_DEFS } from '../interview/interview-gateway-tools.service';
import { HUB_AGENT_SOURCE_TOOLS } from './front-door.constants';

/** The Hub agent's tools as the model reads them (chunk 10c). The allowlist is the token's. */
const obj = (
  properties: Record<string, unknown>,
  required: string[] = [],
): Record<string, unknown> => ({ type: 'object', properties, required });

export const HUB_AGENT_TOOL_DEFS: {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}[] = [
  {
    name: 'hub_search',
    description:
      'Search the Hub ideas, Opportunities (by title or OPP code) and the old Roadmap copy that the person asking may see. Start here for anything named by topic.',
    input_schema: obj({ query: { type: 'string' } }, ['query']),
  },
  {
    name: 'hub_read_idea',
    description:
      "Read one idea: its title, state, words, owner, its pieces and how far each got, and its interview's waiting card.",
    input_schema: obj({ ideaId: { type: 'string' } }, ['ideaId']),
  },
  {
    name: 'hub_read_opportunity',
    description:
      'Read one Opportunity by its OPP code: status, leader, the case, its documents and how far each got, and what happened recently.',
    input_schema: obj({ code: { type: 'string' } }, ['code']),
  },
  {
    name: 'hub_read_activity',
    description:
      'What happened on one idea (ideaId) or Opportunity (code), newest first: interviews, questions, checks, locks, decisions.',
    input_schema: obj({
      ideaId: { type: 'string' },
      code: { type: 'string' },
    }),
  },
  {
    name: 'hub_waiting_on_me',
    description:
      'What is waiting on the person asking, as their Needs you page shows it: the questions passed to them on other people’s ideas, decisions they must make, Opportunities whose leader they choose, and how many unread updates they have. Separately, the questions the Hub is asking on their own ideas, which they answer on each idea’s page and which Needs you does not count.',
    input_schema: obj({}),
  },
  {
    name: 'hub_read_old_roadmap',
    description:
      "Read the Hub's copy of one old Roadmap item by its old OPP code.",
    input_schema: obj({ code: { type: 'string' } }, ['code']),
  },
  {
    name: 'hub_pass_options',
    description:
      'Who a question card can be passed to (people with the Hub), with whether their answer counts. Use before hub_pass_question.',
    input_schema: obj({ questionId: { type: 'string' } }, ['questionId']),
  },
  {
    name: 'hub_start_interview',
    description:
      "Start the interview on one of the asker's own Not started ideas.",
    input_schema: obj({ ideaId: { type: 'string' } }, ['ideaId']),
  },
  {
    name: 'hub_pass_question',
    description:
      'Pass a question card to a person from hub_pass_options, with an optional short note.',
    input_schema: obj(
      {
        questionId: { type: 'string' },
        toUserId: { type: 'integer' },
        note: { type: 'string' },
      },
      ['questionId', 'toUserId'],
    ),
  },
  {
    name: 'hub_close_idea',
    description: "Close one of the asker's own Not started ideas.",
    input_schema: obj({ ideaId: { type: 'string' } }, ['ideaId']),
  },
  {
    name: 'hub_link_ideas',
    description:
      "Link one of the asker's ideas (ideaId) to another idea they can see (linkedId) as evidence.",
    input_schema: obj(
      { ideaId: { type: 'string' }, linkedId: { type: 'string' } },
      ['ideaId', 'linkedId'],
    ),
  },
  {
    name: 'hub_cannot_do',
    description:
      'Say the request is not something the Hub agent can do yet. Name what was asked in a few words.',
    input_schema: obj({ what: { type: 'string' } }, ['what']),
  },
  // hub-qa 12-11: the Product Manual and the Analytics aggregates, defined once with the
  // interview researcher's (the run's token carries them only for an asker who may see them).
  ...HUB_SOURCE_TOOL_DEFS.filter((t) =>
    (HUB_AGENT_SOURCE_TOOLS as readonly string[]).includes(t.name),
  ).map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.input_schema as unknown as Record<string, unknown>,
  })),
];
