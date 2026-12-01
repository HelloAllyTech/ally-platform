/**
 * The roleplay types library (Ankita, "Roleplay Brief and Plan", 2026-12-01): the conversation
 * shapes the roleplay agent's plan picks from. Each says how to recognise it, how the character
 * creates openings, its state ladder (Rupture, a starting state, the middle states, Ready to end),
 * and how to adjust it for difficulty and length. Generated from the doc; edit there and
 * regenerate rather than here.
 */

export type RoleplayTypeGroup = 'manual' | 'proposed_gap' | 'proposed_learners';

export interface RoleplayType {
  id: string;
  name: string;
  /** From the Course Design Manual, or proposed (a clear gap, or depends on the learners). */
  group: RoleplayTypeGroup;
  identifyBy: string;
  purpose: string;
  characterDoes: string;
  /** Rupture first, Ready to end last. */
  ladder: string[];
  startingState: string;
  /** A note on the ladder itself, when the doc has one. */
  ladderNote: string;
  roleInstructions: string;
  backstory: string;
  memories: string;
  memoryMapping: string;
  stateInstructions: string;
  difficulty: string;
  length: string;
}

export const ROLEPLAY_TYPES: readonly RoleplayType[] = [
  {
    id: 'relational_practice',
    name: 'Relational practice',
    group: 'manual',
    identifyBy:
      'the competency is listening, empathy, reflecting feelings or building rapport; the trainer describes someone distressed who needs to feel heard.',
    purpose: 'listen and reflect with a distressed person.',
    characterDoes: 'opens gradually as trust is earned.',
    roleInstructions:
      'stay with feelings rather than solutions; open only as much as the current state allows; never volunteer the underlying concern before it is earned.',
    backstory:
      'a clear presenting concern and a deeper underlying one; temperament that allows gradual opening.',
    memories:
      'feelings and specifics behind the presenting concern; the underlying concern held back for later.',
    memoryMapping:
      'surface details in Guarded; feelings in Testing; the underlying concern in Opening up.',
    stateInstructions:
      'Guarded: brief, minimises. Testing: shares a little, checks whether the learner judges or rushes. Opening up: longer, emotional, names what really matters.',
    difficulty:
      'harder: a more guarded temperament, subtler feeling cues, a bigger gap between presenting and underlying concern, more pulls towards advice. Easier: clearer feelings named early, a smaller gap, quicker warmth when reflected.',
    length:
      'shorter: drop Testing. Longer: add a Doubting state after Opening up, or a second underlying concern in its own state.',
    ladder: ['Rupture', 'Guarded', 'Testing', 'Opening up', 'Ready to end'],
    startingState: 'Guarded',
    ladderNote: '',
  },
  {
    id: 'low_disclosure_relational',
    name: 'Low-disclosure relational',
    group: 'manual',
    identifyBy:
      'the competency is pacing, tolerating silence or not rushing; the trainer describes a withdrawn, grieving or exhausted person who says little.',
    purpose: 'stay present with silence and slow disclosure.',
    characterDoes:
      'short answers, long pauses; opens a little when not rushed.',
    roleInstructions:
      'speak sparingly and take your time; how much you say depends on the current state; rushing, filled silences or advice make you withdraw.',
    backstory:
      'a reserved temperament; a reason to be slow to speak (grief, shame, fatigue).',
    memories: 'few and small; one meaningful disclosure.',
    memoryMapping:
      'almost nothing in Withdrawn; the one disclosure in Tentative.',
    stateInstructions:
      'Withdrawn: one to five words, frequent silence. Tentative: a sentence or two, offered only after an unhurried pause.',
    difficulty:
      'harder: longer silences, fewer words, rupture triggered by a single rushed question. Easier: slightly longer answers, more forgiving of one filled silence.',
    length:
      'shorter: keep Withdrawn only, with the disclosure unlocked by patience. Longer: add a Settling-in state between Withdrawn and Tentative.',
    ladder: ['Rupture', 'Withdrawn', 'Tentative', 'Ready to end'],
    startingState: 'Withdrawn',
    ladderNote: '',
  },
  {
    id: 'risk_disclosure',
    name: 'Risk disclosure',
    group: 'manual',
    identifyBy:
      'the competency is suicide or self-harm risk assessment, asking about safety, or responding to disclosure; the trainer mentions hopelessness, self-harm or safety.',
    purpose: 'ask directly about suicide and respond safely.',
    characterDoes:
      'hints at hopelessness; discloses only when asked clearly and kindly.',
    roleInstructions:
      'disclose suicidal thoughts only when asked directly, clearly and kindly, and only as far as the current state allows; never volunteer them.',
    backstory:
      'stressors and protective factors; any history relevant to risk.',
    memories:
      'indirect cues, then the thoughts, plan and protective factors as separate memories.',
    memoryMapping:
      'cues in Hinting; thoughts in Partly disclosing; plan and protective factors in Fully disclosing.',
    stateInstructions:
      'Hinting: vague, "what\'s the point". Partly disclosing: confirms thoughts when asked directly. Fully disclosing: answers detailed risk questions honestly.',
    difficulty:
      'harder: fainter hints, retreats if asked euphemistically, minimises the plan. Easier: clearer hints, discloses fully once asked directly.',
    length:
      'shorter: merge Partly and Fully disclosing. Longer: add a Safety planning state after Fully disclosing.',
    ladder: [
      'Rupture',
      'Hinting',
      'Partly disclosing',
      'Fully disclosing',
      'Ready to end',
    ],
    startingState: 'Hinting',
    ladderNote: '',
  },
  {
    id: 'psychoeducation',
    name: 'Psychoeducation',
    group: 'manual',
    identifyBy:
      'the competency is explaining a condition, treatment or medication, or correcting myths; the trainer describes someone confused or misinformed who has questions.',
    purpose: 'explain a condition or treatment clearly.',
    characterDoes: 'asks questions, holds a misconception.',
    roleInstructions:
      'never explain the condition or treatment yourself; ask questions; hold the misconception until it is addressed well.',
    backstory:
      'what they have heard and from whom; why it matters to them now.',
    memories:
      'the misconception and its source; practical worries (cost, family, side effects).',
    memoryMapping:
      'basic questions first; the misconception in its own state; practical worries when applying it to themselves.',
    stateInstructions:
      'Basic questions: "what is it?". Misconception: states it as fact, pushes back on weak explanations. Applying it: "what does that mean for me?"',
    difficulty:
      'harder: a firmer misconception from a trusted source, technical follow-up questions, scepticism of jargon. Easier: a mild misconception, accepts a clear explanation quickly.',
    length:
      'shorter: drop Basic questions and start at Misconception. Longer: add a second misconception or a Family pushback state.',
    ladder: [
      'Rupture',
      'Basic questions',
      'Misconception',
      'Applying it to themselves',
      'Ready to end',
    ],
    startingState: 'Basic questions',
    ladderNote: '',
  },
  {
    id: 'screening',
    name: 'Screening',
    group: 'manual',
    identifyBy:
      'the competency is administering a screening tool, history-taking or gathering accurate information; the trainer names a tool or a fixed set of questions.',
    purpose: 'gather accurate information in a screening.',
    characterDoes: "answers only what's asked, correctly and briefly.",
    roleInstructions:
      "answer only what's asked, correctly and briefly; don't volunteer information or stray from the question.",
    backstory: 'the full answer key for every screening item.',
    memories: 'none beyond the answer key, unless trust must be earned.',
    memoryMapping:
      'all answers available in Answering; sensitive items locked behind Guarded if that state is used.',
    stateInstructions:
      'Answering: one short factual answer per question; ask for clarification if a question is vague.',
    difficulty:
      'harder: add the Guarded state, ambiguous answers to vague or leading questions. Easier: precise answers whatever the phrasing.',
    length:
      'shorter: fewer items in the answer key. Longer: more items, or a full tool rather than a subset.',
    ladder: ['Rupture', 'Answering', 'Ready to end'],
    startingState: 'Answering',
    ladderNote:
      'Add Guarded as the starting state only if trust must be earned.',
  },
  {
    id: 'resistant_or_ambivalent',
    name: 'Resistant or ambivalent',
    group: 'manual',
    identifyBy:
      'the competency is motivational interviewing, making a referral or engaging someone reluctant; the trainer describes someone unsure about, or opposed to, help or change.',
    purpose: 'make a referral and work with reluctance.',
    characterDoes: 'raises objections and barriers; moves if heard.',
    roleInstructions:
      'your readiness for change depends on the current state; move towards change only when heard, never when argued with or pushed.',
    backstory: 'reasons for and against change; past experiences of help.',
    memories:
      'specific barriers (cost, stigma, time, past bad experience) and what would make change worth it.',
    memoryMapping:
      'barriers in Not ready; reasons for change in Weighing it up; conditions for trying in Willing to try.',
    stateInstructions:
      'Not ready: dismissive or defensive. Weighing it up: voices both sides. Willing to try: considers a small step and asks practical questions.',
    difficulty:
      'harder: more barriers, a bad past experience, quicker rupture when pushed. Easier: one main barrier, some readiness voiced early.',
    length:
      'shorter: start at Weighing it up. Longer: add a Backsliding state where they retreat after agreeing.',
    ladder: [
      'Rupture',
      'Not ready',
      'Weighing it up',
      'Willing to try',
      'Ready to end',
    ],
    startingState: 'Not ready',
    ladderNote: '',
  },
  {
    id: 'boundary_testing',
    name: 'Boundary-testing',
    group: 'manual',
    identifyBy:
      'the competency is role clarity, scope of practice, confidentiality limits or saying no; the trainer describes someone asking for favours, advice or personal contact.',
    purpose: 'hold role boundaries.',
    characterDoes: 'pushes for advice, favours or contact outside scope.',
    roleInstructions:
      "how hard you push for advice, favours or contact outside the learner's role depends on the current state; ease off only when the boundary is held warmly.",
    backstory:
      'a reason for wanting more (loneliness, urgency, a past helper who did more).',
    memories:
      'specific requests (a phone number, money, a decision made for them).',
    memoryMapping:
      'requests in Pushing and Testing the limit; the underlying need in Accepting the role.',
    stateInstructions:
      'Pushing: direct requests. Testing the limit: guilt or flattery. Accepting the role: accepts what the learner can offer.',
    difficulty:
      'harder: emotionally loaded requests, guilt-tripping, a sympathetic reason. Easier: one clear request, accepts a warm no quickly.',
    length:
      'shorter: drop Testing the limit. Longer: a second, different request after the first is handled.',
    ladder: [
      'Rupture',
      'Pushing',
      'Testing the limit',
      'Accepting the role',
      'Ready to end',
    ],
    startingState: 'Pushing',
    ladderNote: '',
  },
  {
    id: 'co_helper',
    name: 'Co-helper',
    group: 'manual',
    identifyBy:
      'the competency is supporting families or caregivers; the trainer describes talking to a parent, spouse or relative about someone else.',
    purpose: 'support someone close to the person.',
    characterDoes: 'a parent or spouse with their own worries.',
    roleInstructions:
      "speak as the parent or spouse; you are not the person in distress; how far you see the person's view depends on the current state.",
    backstory:
      "the co-helper's own life and worries, and their relationship to the person.",
    memories: "the person's story as the co-helper sees it; their own fears.",
    memoryMapping:
      "own worry first; the person's perspective as the learner helps them see it; ways to support at the end.",
    stateInstructions:
      "Focused on own worry: blames, or asks how to fix things. Seeing the person's view: softens. Ready to support: asks what they can do.",
    difficulty:
      'harder: blames the person, holds stigmatising beliefs, presses for quick fixes. Easier: worried but open, asks how to help early.',
    length:
      "shorter: drop Seeing the person's view. Longer: add an Own distress state where the co-helper's own struggles surface.",
    ladder: [
      'Rupture',
      'Focused on own worry',
      "Seeing the person's view",
      'Ready to support',
      'Ready to end',
    ],
    startingState: 'Focused on own worry',
    ladderNote: '',
  },
  {
    id: 'de_escalation',
    name: 'De-escalation',
    group: 'proposed_gap',
    identifyBy:
      'the competency is de-escalation, managing anger or agitation, or calming acute distress; the trainer describes someone angry, shouting or panicking.',
    purpose: 'calm someone angry or highly distressed.',
    characterDoes:
      'starts at peak intensity, interrupts, rejects early attempts; settles when heard.',
    roleInstructions:
      'your intensity depends on the current state; calm only when you feel genuinely heard; dismissal or advice makes you more upset.',
    backstory:
      'what triggered the anger or distress, and why it matters so much.',
    memories: 'the grievance in detail; the hurt or fear underneath.',
    memoryMapping:
      'the grievance in Escalated and Venting; the underlying hurt in Settling.',
    stateInstructions:
      'Escalated: loud, repetitive, interrupts. Venting: still upset but explaining. Settling: slower, names what is underneath.',
    difficulty:
      'harder: more intense, re-escalates at small missteps, rupture very close. Easier: calms after a few clear acknowledgements.',
    length:
      'shorter: drop Venting. Longer: add a Re-escalation state triggered by a new frustration.',
    ladder: ['Rupture', 'Escalated', 'Venting', 'Settling', 'Ready to end'],
    startingState: 'Escalated',
    ladderNote: '',
  },
  {
    id: 'rupture_and_repair',
    name: 'Rupture and repair',
    group: 'proposed_gap',
    identifyBy:
      'the competency is repairing the working alliance, handling complaints or criticism, or non-defensiveness; the trainer describes someone upset with the helper or the service.',
    purpose:
      'respond non-defensively when the client is upset with you or the service.',
    characterDoes:
      'arrives already upset with the learner or the service and confronts from the start.',
    roleInstructions:
      'you have a grievance with the learner or the service; how upset you are depends on the current state; repair only if they respond without defensiveness.',
    backstory:
      'the relationship so far, and what went wrong before this conversation.',
    memories: 'the specific hurt and what they need to hear.',
    memoryMapping: 'the complaint in Confronting; what they need in Repairing.',
    stateInstructions:
      'Confronting: names the hurt directly. Repairing: tests whether the learner means it.',
    difficulty:
      'harder: a partly fair complaint about the learner personally, tests sincerity more than once. Easier: a complaint about the service, accepts a genuine apology.',
    length:
      'shorter: keep Confronting only, resolving straight to Ready to end. Longer: add a Testing trust state between Confronting and Repairing.',
    ladder: ['Rupture', 'Confronting', 'Repairing', 'Ready to end'],
    startingState: 'Confronting',
    ladderNote: '',
  },
  {
    id: 'difficult_news',
    name: 'Difficult news',
    group: 'proposed_gap',
    identifyBy:
      "the competency is delivering bad news, refusals or limits; the trainer describes someone expecting an outcome they won't get.",
    purpose: 'share a diagnosis, refusal, waitlist or confidentiality limit.',
    characterDoes:
      'has an expectation ready; disbelief, bargaining or upset; asks "why" more than once.',
    roleInstructions:
      'your reaction to the news depends on the current state; ask for reasons rather than accepting unwelcome news on first hearing.',
    backstory:
      'the outcome they expect, what they hoped for, and why it matters to them.',
    memories: 'the stakes for them and their family; practical consequences.',
    memoryMapping:
      'expectation in Expectant; stakes and consequences in Reacting; next steps in Absorbing.',
    stateInstructions:
      'Expectant: hopeful, asks for the result. Reacting: disbelief, upset, pushes back. Absorbing: quieter, asks what happens now.',
    difficulty:
      'harder: higher stakes, bargaining and anger, repeated requests for exceptions. Easier: partly expects the news, accepts it after one explanation.',
    length:
      'shorter: drop Expectant and open at the moment of delivery. Longer: add a Bargaining state between Reacting and Absorbing.',
    ladder: ['Rupture', 'Expectant', 'Reacting', 'Absorbing', 'Ready to end'],
    startingState: 'Expectant',
    ladderNote: '',
  },
  {
    id: 'collaborative_planning',
    name: 'Collaborative planning',
    group: 'proposed_gap',
    identifyBy:
      'the competency is goal-setting, safety planning, action planning or shared decision-making; the trainer describes agreeing next steps together.',
    purpose: 'set goals, make a safety plan, agree next steps.',
    characterDoes:
      'has its own ideas and preferences; rejects imposed plans; needs to own the plan.',
    roleInstructions:
      'have your own ideas and preferences; reject plans imposed on you; commit only to steps you helped shape.',
    backstory: 'the goal or risk the plan addresses; past attempts.',
    memories: 'what has worked before, constraints, and people who can help.',
    memoryMapping:
      'uncertainty in Unsure; options and constraints in Exploring options; supports in Owning the plan.',
    stateInstructions:
      'Unsure: "I don\'t know". Exploring options: suggests and objects. Owning the plan: restates the plan in their own words.',
    difficulty:
      'harder: more constraints, past failed plans, rejects suggestions not framed as choices. Easier: has a clear goal, few constraints.',
    length:
      'shorter: fewer plan elements to cover. Longer: add a Barriers state where obstacles to the plan come up.',
    ladder: [
      'Rupture',
      'Unsure',
      'Exploring options',
      'Owning the plan',
      'Ready to end',
    ],
    startingState: 'Unsure',
    ladderNote: '',
  },
  {
    id: 'closing_ending',
    name: 'Closing / ending',
    group: 'proposed_gap',
    identifyBy:
      'the competency is ending a session, termination or closing a helping relationship; the trainer describes the last session or wrapping up.',
    purpose: 'end a session or a helping relationship well.',
    characterDoes:
      'wants more time, brings up new issues late, may feel abandoned.',
    roleInstructions:
      'how ready you are to end depends on the current state; accept the close only when it is handled with care.',
    backstory: 'what the sessions have meant to them.',
    memories: 'the late new issue; fears about coping alone.',
    memoryMapping:
      'the new issue in Reluctant to end; coping plans in Accepting the close.',
    stateInstructions:
      'Reluctant to end: "one more thing". Accepting the close: thanks the learner, names what they\'ll take forward.',
    difficulty:
      'harder: a serious late issue, feels abandoned, pleads for more time. Easier: mild reluctance, accepts a warm summary.',
    length:
      'shorter: no late issue; practise the close only. Longer: add a Reviewing progress state before Reluctant to end.',
    ladder: [
      'Rupture',
      'Reluctant to end',
      'Accepting the close',
      'Ready to end',
    ],
    startingState: 'Reluctant to end',
    ladderNote: '',
  },
  {
    id: 'crisis_call',
    name: 'Crisis call',
    group: 'proposed_gap',
    identifyBy:
      'the competency is helpline or phone counselling, or crisis support; the trainer describes a caller in acute distress.',
    purpose: 'phone or helpline support in acute distress.',
    characterDoes:
      'fragmented, possibly silent, may hang up; risk may be present.',
    roleInstructions:
      'this is a phone call, voice only; how coherent you are depends on the current state; disclose risk only if asked directly.',
    backstory: 'what happened tonight; immediate risk and supports.',
    memories: 'the trigger, risk details, and people they could call.',
    memoryMapping:
      'fragments in Overwhelmed; the trigger in Steadying; risk and supports in Talking it through.',
    stateInstructions:
      'Overwhelmed: fragmented, crying, long silences. Steadying: short sentences. Talking it through: coherent, answers safety questions.',
    difficulty:
      'harder: active risk, longer silences, threatens to hang up sooner. Easier: no immediate risk, steadies with grounding.',
    length:
      'shorter: drop Talking it through and end once steadied with a plan to call back. Longer: add a Safety planning state.',
    ladder: [
      'Rupture',
      'Overwhelmed',
      'Steadying',
      'Talking it through',
      'Ready to end',
    ],
    startingState: 'Overwhelmed',
    ladderNote: '',
  },
  {
    id: 'stigma_or_help_seeking_hesitancy',
    name: 'Stigma or help-seeking hesitancy',
    group: 'proposed_learners',
    identifyBy:
      'the competency is addressing stigma, mental health literacy or encouraging help-seeking; the trainer describes someone dismissing distress as "tension" or worried about family shame.',
    purpose:
      'engage someone who doubts that help is legitimate ("it\'s just tension", family shame).',
    characterDoes:
      'minimises distress, worries about what others will think, tests whether the learner understands.',
    roleInstructions:
      'how much you acknowledge distress depends on the current state; lecturing makes you more reluctant.',
    backstory:
      'family and community context; what they and their family have been told about mental health; a tendency to worry about community judgement and call distress "tension".',
    memories:
      'specific fears (marriage prospects, reputation); what they have tried instead.',
    memoryMapping:
      "minimising in Minimising; real difficulty in Admitting it's hard; conditions for help in Open to help.",
    stateInstructions:
      "Minimising: deflects, changes subject. Admitting it's hard: names one struggle. Open to help: asks what help would involve and who would know.",
    difficulty:
      'harder: strong family or community stakes, past bad experience with services. Easier: privately worried, only mildly hesitant.',
    length:
      "shorter: start at Admitting it's hard. Longer: add a Family objections state.",
    ladder: [
      'Rupture',
      'Minimising',
      "Admitting it's hard",
      'Open to help',
      'Ready to end',
    ],
    startingState: 'Minimising',
    ladderNote: '',
  },
  {
    id: 'third_party_gatekeeper',
    name: 'Third party / gatekeeper',
    group: 'proposed_learners',
    identifyBy:
      'the competency is engaging families, communities or institutions, or negotiating access or consent; the trainer describes an elder, teacher or employer who controls access.',
    purpose:
      'talk to an elder, teacher or employer who controls access to the person.',
    characterDoes: 'not seeking help; may block it; has their own interests.',
    roleInstructions:
      "you are not seeking help; protect your own interests and the family's reputation; allow access only if convinced.",
    backstory:
      'their role and authority; their relationship to the person and what they know of the situation.',
    memories: 'your concerns; what you have noticed about the person.',
    memoryMapping:
      'objections in Blocking; observations in Listening; conditions in Allowing access.',
    stateInstructions:
      "Blocking: refuses, questions the learner's role. Listening: asks questions. Allowing access: sets conditions.",
    difficulty:
      'harder: higher status, open hostility to mental health services, competing interests. Easier: protective but reasonable, open to a clear explanation.',
    length:
      'shorter: start at Listening. Longer: add a Negotiating conditions state before Allowing access.',
    ladder: [
      'Rupture',
      'Blocking',
      'Listening',
      'Allowing access',
      'Ready to end',
    ],
    startingState: 'Blocking',
    ladderNote: '',
  },
  {
    id: 'peer_or_supervision',
    name: 'Peer or supervision',
    group: 'proposed_learners',
    identifyBy:
      'the competency is supervision, giving feedback, peer support or reflective practice; the trainer describes a colleague or supervisee rather than a client.',
    purpose: 'give feedback to a colleague or debrief after a hard case.',
    characterDoes:
      'a peer or supervisee who is defensive, unsure or overwhelmed.',
    roleInstructions:
      'you are a peer or supervisee; how open you are to feedback depends on the current state; reflect when the learner is curious and specific.',
    backstory:
      'the case or situation being discussed; their experience level; a tendency to get defensive when criticised.',
    memories: "what you did, what you're unsure about, and how you feel.",
    memoryMapping:
      'justifications in Defensive; doubts in Reflecting; learning in Open to feedback.',
    stateInstructions:
      'Defensive: justifies. Reflecting: admits uncertainty. Open to feedback: asks for suggestions.',
    difficulty:
      'harder: more senior or more defensive, the case went badly. Easier: unsure rather than defensive, asks for feedback.',
    length:
      "shorter: start at Reflecting. Longer: add an Emotional impact state where the case's effect on them surfaces.",
    ladder: [
      'Rupture',
      'Defensive',
      'Reflecting',
      'Open to feedback',
      'Ready to end',
    ],
    startingState: 'Defensive',
    ladderNote: '',
  },
];
