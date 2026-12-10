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
      'What is waiting on the person asking: question cards passed to them, their own ideas’ waiting questions, decisions they must make.',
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
];
