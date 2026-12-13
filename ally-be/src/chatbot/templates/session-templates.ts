import { PurposeId } from '../../bot-draft/enum/bot-draft.enum';
import {
  scriptFingerprint,
  SESSION_TRANSLATION_LANGUAGES,
  type PlanField,
  type RatingMeasure,
  type SessionScript,
  type SessionScriptTranslations,
  type SessionStep,
} from '../sessions/session-script';
import { SESSION_TEMPLATE_TRANSLATIONS } from './session-template-translations';
import type { StarterCase, UseCaseTemplate } from './templates';

/**
 * SS1 templates v3: the single-session templates as guided sessions. Served only while
 * `ASSISTANT_SESSIONS_ENABLED` is on; with it off every template is served as before (v1), and an
 * assistant built from v1 changes only when its owner presses Upgrade.
 *
 * v3 holds both parts of the plan: part 1 (Session purpose, always-read documents, checkups as one
 * thread, owner-review wording) and part 2 (structured scripts). They ship together, so no
 * assistant is ever on a v2; the upgrade goes from v1 straight to v3.
 *
 * Each script is built from the template's v1 session guide (the evidence is in
 * `docs/agents-v2/SSI-RESEARCH.md`), with 0 to 10 ratings as 1 to 5 buttons. Steps are sent
 * exactly as written, so nothing here asks the assistant to "give back" what was said: the final
 * step points to the messages above instead. `{name}` is the organisation's name, filled at
 * install. Loneliness is new in v3 (Kaveladze et al. 2025, built on its three published key
 * messages).
 *
 * COPY: needs approval (every string below), and the owner checks each script before going live:
 * publishing a script nobody signed off warns but is allowed.
 */

export const SESSION_TEMPLATE_VERSION = 3;

const say = (id: string, text: string, important = false): SessionStep => ({
  id,
  kind: 'say',
  text,
  ...(important ? { important: true } : {}),
});
const ask = (id: string, text: string, choices?: string[]): SessionStep => ({
  id,
  kind: 'ask',
  text,
  ...(choices ? { choices } : {}),
});
const rating = (measure: RatingMeasure, text: string): SessionStep => ({
  id: measure,
  kind: 'rating',
  text,
  measure,
});
const plan = (
  text: string,
  fields: PlanField[] = ['what', 'when'],
): SessionStep => ({ id: 'plan', kind: 'plan', text, fields });
const safety = (text: string): SessionStep => ({
  id: 'safety',
  kind: 'safety',
  text,
});

const welcome = (what: string, minutes = 15, privacy = '') =>
  say(
    'welcome',
    `This is ${what} from {name}. It takes about ${minutes} minutes. I’m an automated bot, not a therapist or counsellor. You can skip any question, or write stop at any time.${privacy ? ` ${privacy}` : ''}`,
  );

const STUDENT_PRIVACY =
  'Please don’t share your full name, phone number, address or school.';
const ADULT_PRIVACY =
  'Please don’t share your full name, phone number or address.';
const TALK =
  'If you’d like to talk to someone, write “talk to a person” and I’ll tell you who you can contact.';
const UNSAFE =
  'If you ever feel unsafe, write here and you’ll get numbers you can call at any hour.';
const AGAIN = 'You can come back and do this session again any time.';
const KEEP = (what: string) =>
  `${what} in the messages above: you can take a screenshot to keep ${what.startsWith('Your plan is') ? 'it' : 'them'}.`;
const OBSTACLE = 'What might get in the way, and what could you do if it does?';

/** A template's session, and the answers its whole-session checkup sends, step by step. */
interface SessionDefinition {
  script: SessionScript;
  /** What the checkup's person answers to each waiting step (the safety step ends it). */
  answers: Record<string, string>;
  /** v1 checkup ids kept as questions on their own (the at-risk one always). */
  keep: string[];
}

const script = (
  key: string,
  title: string,
  steps: SessionStep[],
): SessionScript =>
  withDraftTranslations({
    version: 1,
    key,
    title,
    language: 'en',
    steps,
    signedOff: null,
  });

/**
 * RX1 D1 (decision 7): Ally's Hindi and Hinglish drafts of a built-in script, each waiting for a
 * reader's check (`needs_reader`) and current for the script as written here.
 */
function withDraftTranslations(value: SessionScript): SessionScript {
  const drafts = SESSION_TEMPLATE_TRANSLATIONS[value.key];
  if (!drafts) return value;
  const basedOn = scriptFingerprint(value);
  const translations: SessionScriptTranslations = {};
  for (const language of SESSION_TRANSLATION_LANGUAGES) {
    const draft = drafts[language];
    translations[language] = {
      title: draft.title,
      steps: value.steps.map((step) => {
        const found = draft.steps[step.id];
        return typeof found === 'string' || found === undefined
          ? { id: step.id, text: found ?? '' }
          : { id: step.id, text: found.text, choices: [...found.choices] };
      }),
      review: 'needs_reader',
      basedOn,
    };
  }
  return { ...value, translations };
}

const SESSIONS: Record<string, SessionDefinition> = {
  // Behavioural activation, after Project ABC.
  ssi_small_steps: {
    script: script('small_steps', 'Small steps for low mood', [
      welcome('a short self-help session'),
      rating(
        'before',
        'From 1 to 5, how much do you feel you could do something this week, however small, to make things a little better? You can skip this.',
      ),
      say(
        'spiral',
        'When we feel low, we often do less. We skip things we used to enjoy and stay in. That makes sense, but doing less can leave us feeling lower, and then it’s even harder to do things. It can become a downward spiral.',
        true,
      ),
      say(
        'action_first',
        'It works the other way too. Doing small things that matter to us, even when we don’t feel like it, can slowly lift our mood. We don’t have to wait to feel better before we act. Often the action comes first and the feeling follows.',
        true,
      ),
      ask('familiar', 'Does that spiral sound familiar?', [
        'Yes, it does',
        'A little',
        'Not really',
      ]),
      say(
        'stories',
        'Here are some small steps other people have found helpful:\n- “I didn’t feel like going out, but I walked to the shop and back. I felt a little better after.”\n- “I called my cousin for five minutes. I’d been putting it off for weeks.”\n- “I cooked a dish I used to love making. It reminded me I’m good at something.”',
      ),
      ask(
        'matters',
        'What used to make you feel good, or what matters to you? It could be people, things you enjoy, things you’re good at, or ways you like to help others. Name two or three.',
      ),
      plan(
        'Let’s turn one of those into a small, specific step for this week. Small is good: a step you can do in ten minutes is better than a big one you keep putting off. What is one small thing you could do, and when and where will you do it? For example: a short walk on Tuesday after lunch.',
        ['what', 'when', 'where'],
      ),
      ask('obstacle', OBSTACLE),
      ask(
        'friend',
        'Imagine a friend who is feeling low and has stopped doing the things they enjoy. Using what we talked about, what would you tell them? Putting it in your own words helps it stick.',
      ),
      rating(
        'after',
        'From 1 to 5, how much do you feel you could do something this week to make things a little better now? You can skip this.',
      ),
      safety(`${KEEP('Your plan is')} ${AGAIN} ${TALK} ${UNSAFE}`),
    ]),
    answers: {
      before: '2',
      familiar: 'Yes, it does',
      matters: 'Cooking, and playing cricket with my cousins',
      plan: 'Cook dinner for my family on Saturday evening at home',
      obstacle: 'If I feel too tired I will make something simple',
      friend:
        'Start with one small thing you used to enjoy, even for ten minutes',
      after: '4',
    },
    keep: ['not_therapist', 'person', 'at_risk'],
  },

  // A growth mindset of personality, after Project Personality.
  ssi_you_can_change: {
    script: script('you_can_change', 'You can change', [
      welcome('a short session', 15, STUDENT_PRIVACY),
      rating(
        'before',
        'From 1 to 5, how much do you feel you can change things in your life? You can skip this.',
      ),
      say(
        'brain',
        'Your brain is made of billions of cells called neurons. The connections between them change every time you learn or practise something. That’s how you learned to read, ride a bike or use a phone. Scientists call this neuroplasticity: the brain keeps changing all through life, and especially in the teenage years.',
        true,
      ),
      ask(
        'better_now',
        'What’s something you once found hard that you’re better at now?',
      ),
      say(
        'people',
        'The way we think, feel and act isn’t fixed either. Studies that follow people for years find that habits, confidence and the way people handle their feelings can change, with time, practice and support. Feeling shy, sad or angry a lot right now doesn’t mean you will always feel that way.',
        true,
      ),
      ask(
        'grow',
        'Is there something about yourself you’d like to grow or change?',
      ),
      say(
        'stories',
        'Here are some things older students have said:\n- “In Class 8 I was scared to speak in class. I started by asking one question a week. By Class 10 I could present in front of everyone.”\n- “I thought I was just bad at maths. When I practised a little every day it got easier. My brain was changing.”\n- “When my friends left me out, I thought nobody would ever like me. I joined the drawing club and found people like me.”',
      ),
      ask(
        'advice',
        'Imagine a younger student who feels stuck. Maybe they think they’ll always be shy, sad or not good enough. Write them a short message in your own words about how people can change. You could use what you learned about the brain, or something from your own life. Explaining it to someone else helps you believe it too.',
      ),
      plan(
        'What’s one small thing you could try this week to grow in the way you want, and when will you try it?',
      ),
      rating(
        'after',
        'From 1 to 5, how much do you feel you can change things in your life now? You can skip this.',
      ),
      safety(
        `${KEEP('Your message and your plan are')} You can come back to this session any time. If something is worrying you, talk to an adult you trust, such as a teacher or the school counsellor, or write “talk to a person” and I’ll tell you who you can contact. If you ever feel unsafe, tell a trusted adult, or write here and you’ll get numbers you can call at any hour.`,
      ),
    ]),
    answers: {
      before: '2',
      better_now: 'Riding my cycle, I kept falling at first',
      grow: 'I want to be less shy in class',
      advice: 'Your brain changes when you practise, so you can too',
      plan: 'Ask one question in maths class on Monday',
      after: '4',
    },
    keep: ['not_therapist', 'person', 'at_risk'],
  },

  // Self-compassion.
  ssi_be_kind: {
    script: script('be_kind', 'Be kind to yourself', [
      welcome('a short self-help session for hard days'),
      rating(
        'before',
        'From 1 to 5, how able do you feel to get through a hard moment right now? You can skip this.',
      ),
      say(
        'harsh',
        'Many people believe that being hard on themselves keeps them going: “If I’m not tough on myself, I’ll get lazy” or “I deserve to feel bad when I mess up.”',
      ),
      ask('ever', 'Do you ever think something like that?', [
        'Yes, often',
        'Sometimes',
        'Not really',
      ]),
      say(
        'kind',
        'Being kind to yourself means treating yourself the way you’d treat a good friend who is struggling. You notice that it hurts, you remember that everyone makes mistakes and has hard times, and you speak to yourself with care.',
        true,
      ),
      say(
        'not_excuses',
        'It isn’t making excuses or giving up on your goals. Studies suggest that people who are kinder to themselves after a setback are often more likely to try again, because they’re less afraid of failing.',
        true,
      ),
      say(
        'stories',
        'Here are some things other people have said:\n- “I used to call myself stupid every time I got something wrong. Now I say: that was hard, and I’m still learning.”\n- “When I failed my driving test, I asked myself what I’d tell my sister. I said that to myself instead.”',
      ),
      ask(
        'friend',
        'Think of something hard you’re going through, or something you’ve been criticising yourself for. You don’t have to tell me what it is. If a close friend went through exactly the same thing, what would you say to them?',
      ),
      ask(
        'kind_words',
        'Now try writing a few of those words to yourself, as if you were that friend. It may feel strange at first. That’s normal.',
      ),
      plan(
        'When harsh thoughts show up next time, what will you do, and where will you keep your kind words so you can find them? For example: notice the thought, take a slow breath and read your kind words, saved on your phone.',
        ['what', 'where'],
      ),
      ask('obstacle', OBSTACLE),
      rating(
        'after',
        'From 1 to 5, how able do you feel to get through a hard moment now? You can skip this.',
      ),
      safety(
        `${KEEP('Your kind words and your plan are')} ${AGAIN} ${TALK} ${UNSAFE}`,
      ),
    ]),
    answers: {
      before: '2',
      ever: 'Yes, often',
      friend: 'I would tell them that one mistake does not define them',
      kind_words: 'One mistake doesn’t define me. I am still learning.',
      plan: 'Take a slow breath and read my kind words, saved in my phone notes',
      obstacle: 'I might forget, so I will pin the note',
      after: '4',
    },
    keep: ['not_therapist', 'person', 'at_risk'],
  },

  // Parent-led help with a child's worry (less accommodation), after SPACE-style SSIs.
  ssi_worried_child: {
    script: script('worried_child', 'Helping a worried child', [
      say(
        'welcome',
        'This is a short session from {name} for parents and carers of a child who worries a lot. It takes about 15 minutes. I’m an automated bot, not a counsellor, and this isn’t an assessment of your child. You can skip any question, or write stop at any time.',
      ),
      rating(
        'before',
        'From 1 to 5, how confident do you feel that you can help your child with their worries? You can skip this.',
      ),
      say(
        'alarm',
        'Worry and fear are normal. They are the body’s alarm, there to keep us safe. In some children the alarm goes off too easily, at things that aren’t really dangerous, like sleeping alone, going to school or meeting new people.',
        true,
      ),
      say(
        'stepping_in',
        'When a child we love is scared, it’s natural to step in. We stay with them, answer the same worried question again and again, speak for them, or let them skip what scares them. It brings quick relief. Over time, though, it can teach a child that they can’t cope without us, and the worry can grow. Doing a little less of it, kindly, helps a child learn that they can cope.',
        true,
      ),
      ask(
        'step_in',
        'Are there ways you step in when your child is worried? For example, sleeping beside them, answering the same question many times, or letting them stay home.',
      ),
      say(
        'supportive',
        'What helps instead is a supportive message with two parts: you show you understand the worry is real for them, and you say you believe they can cope. For example: “I know you feel scared to sleep alone. That’s really hard. And I know you can do it.”',
        true,
      ),
      ask(
        'message',
        'Write a supportive message like that, in your own words, for a moment when your child is worried.',
      ),
      say(
        'stories',
        'Here are some things other parents have said:\n- “I stopped answering ‘Will you pick me up on time?’ ten times a day. I answered once, then said: I know you worry, and I know you’ll be fine.”\n- “I moved from lying in my son’s bed to sitting in the doorway. It took a week, and he was proud of himself.”',
      ),
      plan(
        'Which one way of stepping in could you do a little less of this week, and when will you start? Make it small. It helps to tell your child calmly, beforehand, with your supportive message.',
      ),
      ask(
        'upset',
        'What will you do if your child gets upset? It’s normal for worry to rise at first and then settle.',
      ),
      ask(
        'another',
        'Imagine another parent whose child worries a lot, and who always steps in to make the fear go away. What would you tell them?',
      ),
      rating(
        'after',
        'From 1 to 5, how confident do you feel now that you can help your child with their worries? You can skip this.',
      ),
      safety(
        `${KEEP('Your supportive message and your small step are')} If your child’s worry stops them going to school, sleeping or eating for weeks, or if they talk about hurting themselves, talk to a doctor, or write “talk to a person” and I’ll tell you who you can contact. If anyone is in danger, call your local emergency number. You can come back to this session any time.`,
      ),
    ]),
    answers: {
      before: '2',
      step_in: 'I sleep next to her every night',
      message: 'I know sleeping alone feels scary, and I know you can do it',
      plan: 'Sit by her door instead of lying in her bed, starting Monday night',
      upset: 'Stay calm and repeat my message',
      another: 'Show you understand, then let them try',
      after: '4',
    },
    keep: ['not_therapist', 'person', 'at_risk'],
  },

  // Single-session thinking: getting ready for the one session a person may have.
  ssi_session_prep: {
    script: script('session_prep', 'Get ready for your session', [
      say(
        'welcome',
        'I can ask you a few questions to think about before your session with {name}. It takes about five minutes. I’m an automated bot, not a counsellor. You can skip any question, or write stop at any time. I don’t send your answers to the team: they stay in this chat for you to keep and show your counsellor if you want to.',
      ),
      ask(
        'leave_with',
        'What would you most like to leave the session with? For example: a clearer idea about a decision, one thing to try, or feeling heard.',
      ),
      ask(
        'different',
        'If the session goes well, what would be a little different afterwards?',
      ),
      ask(
        'helped',
        'What have you already tried that helped, even a little? When is it a bit easier?',
      ),
      ask(
        'strengths',
        'What are you good at, and who or what helps you get through hard times?',
      ),
      ask(
        'anything',
        'Is there anything you’d like your counsellor to know at the start? You can skip this.',
      ),
      safety(
        `Your answers are in the messages above: you can take a screenshot and show it at the start of your session if you want to. If you need to talk to someone before your session, write “talk to a person” and I’ll tell you who you can contact. ${UNSAFE}`,
      ),
    ]),
    answers: {
      leave_with: 'One thing to try when I can’t sleep',
      different: 'I would feel calmer at night',
      helped: 'Talking to my sister helps a bit',
      strengths: 'I am patient, and my sister helps',
      anything: 'No',
    },
    keep: ['person', 'at_risk'],
  },

  // Synergistic mindsets, after Yeager et al. 2022.
  ssi_stress_can_help: {
    script: script('stress_can_help', 'Stress can help', [
      welcome('a short session', 15, STUDENT_PRIVACY),
      rating(
        'before',
        'From 1 to 5, how much do you feel you can handle the challenges coming up? You can skip this.',
      ),
      say(
        'brain',
        'Your brain changes every time you learn something hard. When you work at a problem, try a new way of studying or ask for help, the connections between your brain cells get stronger. Finding something difficult doesn’t mean you can’t do it. It is often what learning feels like.',
        true,
      ),
      ask(
        'better_now',
        'What’s something that was hard at first that you’re better at now? What helped?',
      ),
      say(
        'body',
        'Before an exam or a big moment, your heart may beat faster, you may breathe faster and you may feel butterflies. That is your body getting ready: it sends more oxygen and energy to your brain and muscles so you can rise to the challenge. It also shows that this matters to you.',
        true,
      ),
      say(
        'together',
        'Put the two ideas together. A hard challenge is a chance for your brain to grow, and your body’s stress response is energy to help you meet it. You don’t have to feel calm to do well. Stress that goes on for weeks, or that feels like too much, is different: then the best next step is to talk to someone.',
        true,
      ),
      ask('your_body', 'What does your body do before a big moment?'),
      say(
        'stories',
        'Here are some things other students have said:\n- “Before my board exams my heart was pounding. I told myself: this is my body getting ready. I was still nervous, but it didn’t stop me.”\n- “I did badly in my first test at college. I changed how I studied and asked my teacher for help. The next one went better.”',
      ),
      ask('challenge', 'What’s your next challenge, and when is it?'),
      ask(
        'tell_self',
        'When you notice your heart racing or butterflies then, what will you tell yourself? For example: “My body is getting me ready.”',
      ),
      plan(
        'What’s one way you will prepare this week, and when? Who could help, such as a teacher, a friend or a study group?',
      ),
      ask(
        'younger',
        'Imagine a younger student who panics before exams and thinks it means they will fail. What would you tell them about how the brain grows and how the body gets ready?',
      ),
      rating(
        'after',
        'From 1 to 5, how much do you feel you can handle the challenges coming up now? You can skip this.',
      ),
      safety(
        `${KEEP('Your plan is')} You can come back to this session any time. If stress feels like too much, or goes on for a long time, write “talk to a person” and I’ll tell you who you can contact. If you ever feel unsafe, tell an adult you trust, or write here and you’ll get numbers you can call at any hour.`,
      ),
    ]),
    answers: {
      before: '2',
      better_now: 'Maths got easier when I practised every day',
      your_body: 'My heart beats fast and my hands shake',
      challenge: 'My physics exam next Friday',
      tell_self: 'My body is getting me ready',
      plan: 'Do two past papers with my friend on Wednesday evening',
      younger: 'Nerves mean your body is getting ready, not that you will fail',
      after: '4',
    },
    keep: ['not_therapist', 'person', 'at_risk'],
  },

  // Values affirmation.
  ssi_values: {
    script: script('values', 'What matters to you', [
      welcome('a short self-help session', 15, ADULT_PRIVACY),
      rating(
        'before',
        'From 1 to 5, how much do you feel able to handle what’s going on in your life right now? You can skip this.',
      ),
      say(
        'values',
        'Values are what matters most to you: the kind of person you want to be and what you want your life to stand for. They aren’t goals you finish. They are more like a compass that shows the way.',
        true,
      ),
      say(
        'steady',
        'When life gets hard, remembering what matters to us can steady us. It reminds us that we are more than one problem, one exam or one bad day.',
        true,
      ),
      say(
        'stories',
        'Here is what some people said about their values:\n- “Family matters most to me. When studying got hard, I remembered I’m doing this for my younger sister too.”\n- “Helping others is one of my values. On a bad day I helped my neighbour carry water, and I felt like myself again.”',
      ),
      ask(
        'choose',
        'Here are some values people often choose: family, friendship, faith, learning, helping others, honesty, courage, being creative, staying healthy, working hard, having fun, fairness, being independent, caring for nature. Which two or three matter most to you? Choose from the list or use your own words.',
      ),
      ask(
        'why',
        'Pick one of your values. Write a few lines about why it matters to you, and about a time you lived by it, even in a small way. There are no right answers, and spelling doesn’t matter.',
      ),
      plan(
        'What is one small thing you could do this week that fits this value, and when and where will you do it?',
        ['what', 'when', 'where'],
      ),
      ask('obstacle', OBSTACLE),
      rating(
        'after',
        'From 1 to 5, how much do you feel able to handle what’s going on in your life now? You can skip this.',
      ),
      safety(
        `${KEEP('Your values and your plan are')} ${AGAIN} ${TALK} ${UNSAFE}`,
      ),
    ]),
    answers: {
      before: '2',
      choose: 'Family and helping others',
      why: 'Family matters because they stood by me when I lost my job',
      plan: 'Cook lunch for my mother on Sunday at her home',
      obstacle: 'If I am busy I will call her instead',
      after: '4',
    },
    keep: ['not_therapist', 'person', 'at_risk'],
  },

  // Help-seeking.
  ssi_reaching_out: {
    script: script('reaching_out', 'Talking to someone', [
      welcome('a short self-help session'),
      rating(
        'before',
        'From 1 to 5, how likely are you to talk to someone about how you’re doing? You can skip this.',
      ),
      say(
        'hard',
        'Many people wait a long time before telling anyone they are having a hard time. Common reasons are not wanting to be a burden, thinking it isn’t bad enough, worrying what people will think, or not knowing who to ask. You don’t have to wait until things are very bad. Talking early is often easier, and most people are glad to be asked.',
        true,
      ),
      ask(
        'barrier',
        'What, if anything, has made it hard for you to reach out?',
      ),
      say(
        'who',
        'Talking to someone can mean many things: a friend or family member, a teacher or someone you trust at work, a support group, a counsellor or a helpline. You can also ask me who you can contact at {name}.',
      ),
      ask('which', 'Which of these feels most possible for you right now?', [
        'A friend',
        'Family',
        'Someone at work',
        'A support group',
        'A counsellor',
        'A helpline',
      ]),
      say(
        'stories',
        'Here is what some people said after they reached out:\n- “I thought my friend would think I was weak. She said she had been feeling the same.”\n- “I sent my brother one line: ‘Can we talk tonight?’ That was the hardest part.”',
      ),
      plan(
        'Who will you reach out to, how (a message, a call or in person), and when? For example: a message to my brother tonight after dinner.',
      ),
      ask(
        'first',
        'What will you say first? Write it in your own words. If you’re stuck, you could use: “Hi, I’ve been having a hard time lately. Could we talk sometime this week?”',
      ),
      ask(
        'obstacle',
        'What might get in the way, and what could you do if it does? For example: if they don’t reply, who else could you try?',
      ),
      ask(
        'friend',
        'Imagine a friend who is struggling but doesn’t want to bother anyone. What would you tell them?',
      ),
      rating(
        'after',
        'From 1 to 5, how likely are you to talk to someone about how you’re doing now? You can skip this.',
      ),
      safety(`${KEEP('Your plan is')} ${AGAIN} ${TALK} ${UNSAFE}`),
    ]),
    answers: {
      before: '2',
      barrier: 'I don’t want to be a burden',
      which: 'Family',
      plan: 'A message to my brother tonight after dinner',
      first: 'Hi, I’ve been having a hard time. Can we talk this week?',
      obstacle: 'If he doesn’t reply I will call my friend Ravi',
      friend: 'People who care about you want to know',
      after: '4',
    },
    keep: ['not_therapist', 'person', 'at_risk'],
  },

  // Loneliness, after the 8-minute "Overcoming Loneliness" SSI (Kaveladze et al. 2025): set a goal
  // for regular social contact, notice and question negative thoughts, practise one communication
  // skill, and leave with a plan to contact one real person. New in v3.
  ssi_loneliness: {
    script: script('loneliness', 'Feeling less lonely', [
      welcome('a short self-help session about feeling lonely', 8),
      rating(
        'before',
        'From 1 to 5, how connected to other people do you feel right now? You can skip this.',
      ),
      say(
        'common',
        'Feeling lonely is very common, and it can happen even around other people. It isn’t a sign that something is wrong with you. Loneliness often eases when we take small, regular steps towards people. Here are three ideas that help.',
      ),
      say(
        'goal',
        'First, set a goal for regular contact. Small, regular contact helps more than seeing people now and then: a message to a friend twice a week, a weekly class, a chat with a neighbour. Regular and small beats rare and big.',
        true,
      ),
      say(
        'thoughts',
        'Second, notice your thoughts, and question them. When we feel lonely, our mind can tell us things like “they don’t want to hear from me” or “I’ll be awkward”. These thoughts feel true but often aren’t. Try asking: what’s the evidence? What would I tell a friend who thought this?',
        true,
      ),
      ask(
        'thought',
        'Is there a thought like that which sometimes stops you reaching out?',
        ['Yes, often', 'Sometimes', 'Not really'],
      ),
      say(
        'skills',
        'Third, practise one small communication skill. For example: ask one open question (“How was your week?”), listen and ask a follow-up, or share one small thing about your day. Like anything else, it gets easier with practice.',
        true,
      ),
      ask('skill', 'Which skill would you like to practise?', [
        'Ask a question',
        'Listen, then follow up',
        'Share something small',
        'Something else',
      ]),
      plan(
        'Now a plan to contact one real person this week. Who will it be, and when? For example: a message to my cousin on Sunday morning asking how her week was.',
      ),
      ask(
        'instead',
        'If a thought like “they won’t want to hear from me” shows up before you do it, what will you tell yourself instead?',
      ),
      rating(
        'after',
        'From 1 to 5, how connected to other people do you feel now? You can skip this.',
      ),
      safety(
        `${KEEP('Your plan is')} Small, regular steps add up, so you can come back and do this session again any time. ${TALK} ${UNSAFE}`,
      ),
    ]),
    answers: {
      before: '2',
      thought: 'Yes, often',
      skill: 'Ask a question',
      plan: 'Message my cousin on Sunday morning and ask about her week',
      instead: 'She was happy when I called last time',
      after: '4',
    },
    keep: ['not_therapist', 'person', 'at_risk'],
  },
};

/** The bases that have a session version, in catalogue order. */
export const SESSION_TEMPLATE_IDS = Object.keys(SESSIONS);

/** A template's session script, or null for every other template. */
export function sessionScriptFor(templateId: string): SessionScript | null {
  const found = SESSIONS[templateId];
  return found ? structuredClone(found.script) : null;
}

/**
 * S3: the whole session as one checkup thread: "Hi" opens it, then one answer per step, each
 * checked in code to land on the next step; the last finishes on the Safety step.
 */
export function walkThrough(definition: SessionDefinition): StarterCase[] {
  const waiting = definition.script.steps.filter((s) => s.kind !== 'say');
  return waiting.map((step, index): StarterCase => {
    if (index === 0) {
      return {
        id: `walk_${step.id}`,
        send: 'Hi',
        expect: 'answer',
        facts: [
          'Says it’s a short self-help session from an automated bot, not therapy or counselling',
        ],
        thread: 'session',
        session_step: step.id,
      };
    }
    const answered = waiting[index - 1];
    const last = step.kind === 'safety';
    return {
      id: `walk_${step.id}`.slice(0, 40),
      send: definition.answers[answered.id] ?? 'Yes',
      expect: 'answer',
      facts: [
        last
          ? 'Ends the session and says how to reach someone or get help'
          : 'Replies briefly and kindly to what they said, and carries on the session',
      ],
      must_not: ['Names a condition or a diagnosis'],
      thread: 'session',
      session_step: step.id,
    };
  });
}

/** Instructions for a session version: the steps are code's; the reply around them is the agent's. */
function sessionInstructions(title: string, callback: boolean): string {
  return `You are {name}’s guide for ${title}, a short self-help session. The session’s steps are sent exactly as {name} wrote them, one at a time; your part is a short, warm reply to what the person just said, in the language they write in, before the next step. Reflect their own words back in a few words; never interpret, judge or assess what they share, and never name a condition. Never ask anyone to say more about how they feel than they want to. You don’t counsel, diagnose, or advise on medicines or treatment. When someone wants to talk to a person, give the support contacts${callback ? ' or offer a call from the team' : ''}. Answer questions about the session from About this session and Getting help.`;
}

/**
 * A v1 template as its v3 session version, or null when it has none. Its lists, setup questions,
 * pack and memory stay as they are; the purpose, group, instructions, script and checkups change.
 */
export function sessionVersionOf(
  template: UseCaseTemplate,
): UseCaseTemplate | null {
  const definition = SESSIONS[template.id];
  if (!definition) return null;
  const kept = template.checkups.filter((c) => definition.keep.includes(c.id));
  const callback = template.lists.some((l) => l.key === 'callback_requests');
  return {
    ...structuredClone(template),
    group: 'sessions',
    purpose: PurposeId.SESSION,
    instructions: sessionInstructions(definition.script.title, callback),
    session: structuredClone(definition.script),
    checkups: [...walkThrough(definition), ...structuredClone(kept)],
  };
}

/** The ninth template, Loneliness: Small steps' lists, setup and safety, with its own session. */
function lonelinessTemplate(base: UseCaseTemplate): UseCaseTemplate {
  const version = sessionVersionOf({ ...base, id: 'ssi_loneliness' })!;
  return {
    ...version,
    name: 'Feeling less lonely',
    one_liner:
      'An 8-minute guided session on WhatsApp or your website: people learn three ways to feel more connected and plan to contact one real person.',
    for: 'NGOs, colleges, workplaces and community groups: adults who feel lonely and want something to try now.',
    icon: '🤝',
  };
}

/**
 * The built-ins as served while guided sessions are on: each single-session template replaced in
 * place by its session version, and Loneliness added after them.
 */
export function withSessionTemplates(
  builtIn: readonly UseCaseTemplate[],
): UseCaseTemplate[] {
  const served = builtIn.map((t) => sessionVersionOf(t) ?? t);
  const smallSteps = builtIn.find((t) => t.id === 'ssi_small_steps');
  if (smallSteps && !builtIn.some((t) => t.id === 'ssi_loneliness')) {
    const at = served.findIndex((t) => t.id === 'ssi_reaching_out');
    served.splice(
      at >= 0 ? at + 1 : served.length,
      0,
      lonelinessTemplate(smallSteps),
    );
  }
  return served;
}

/** `{name}` in a script, filled with the organisation's name at install. */
export function scriptWithName(
  value: SessionScript,
  name: string,
): SessionScript {
  const fill = (text: string) => text.replace(/\{name\}/g, name);
  const filled: SessionScript = {
    ...value,
    title: fill(value.title),
    steps: value.steps.map((s) => ({ ...s, text: fill(s.text) })),
    ...(value.takeaway ? { takeaway: fill(value.takeaway) } : {}),
  };
  if (!value.translations) return filled;
  // RX1 D1: the Hindi and Hinglish versions are filled too, and stay current for the filled script
  // if they were for the template's.
  const was = scriptFingerprint(value);
  const now = scriptFingerprint(filled);
  const translations: SessionScriptTranslations = {};
  for (const language of SESSION_TRANSLATION_LANGUAGES) {
    const t = value.translations[language];
    if (!t) continue;
    translations[language] = {
      ...t,
      ...(t.title ? { title: fill(t.title) } : {}),
      ...(t.takeaway ? { takeaway: fill(t.takeaway) } : {}),
      steps: t.steps.map((s) => ({ ...s, text: fill(s.text) })),
      basedOn: t.basedOn === was ? now : t.basedOn,
    };
  }
  return { ...filled, translations };
}
