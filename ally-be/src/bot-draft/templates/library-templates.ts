import { BotDraftTone, SafetyPackId } from '../enum/bot-draft.enum';

/**
 * Ally template chatbots (stage 3): finished starting points with real knowledge, owned by Ally and
 * copied onto a builder's blank chatbot. Distinct from the T1 use-case templates in
 * `chatbot/templates/templates.ts` (lists, setup questions and checkups, no knowledge), which each
 * library template builds on through `base`: its lists, setup questions, starter checkup and
 * safety pack come from there.
 *
 * A flag-free registry in code, versioned per template: a copy records the id and version it came
 * from (`chatbot_template_installs.template_version`) and is the builder's own from then on. It is
 * not the curated pool and has none of `is_global`'s sharing semantics: every document is copied as
 * the chatbot's own private document.
 *
 * Written for adults (plan stage 4, "Minors"), in plain words. No helpline numbers of any country:
 * the crisis reply carries the findahelpline.com link and the builder's own numbers (R6). Bracketed
 * text is for the builder to replace.
 */

// COPY: needs approval — every string in this file (personas, rules, documents).

export interface LibraryTemplateDocument {
  title: string;
  text: string;
}

export interface LibraryTemplate {
  id: string;
  version: number;
  /** The T1 template whose lists, setup questions, checkups and pack this one installs. */
  base: string;
  name: string;
  oneLiner: string;
  for: string;
  pack: SafetyPackId;
  persona: {
    /** `{name}` is the organisation's name. */
    greeting: string;
    tone: BotDraftTone;
    instructions: string;
  };
  /** The owner's own rules, on top of the safety pack. */
  rules: string[];
  languages: string[];
  suggestedQuestions: string[];
  declineText: string;
  documents: LibraryTemplateDocument[];
}

export const LIBRARY_TEMPLATES: LibraryTemplate[] = [
  {
    id: 'lib-helpline-front-door',
    version: 1,
    base: 'helpline',
    name: 'Helpline front door',
    oneLiner:
      'Answers questions about your helpline and helps people reach a person.',
    for: 'Counselling services, helplines and support lines.',
    pack: SafetyPackId.MENTAL_HEALTH,
    persona: {
      greeting:
        "Hello, I'm the assistant for {name}. I can tell you how our service works, when we're open and how to reach one of our team. I'm not a counsellor. If you need to talk to someone now, ask me and I'll tell you how.",
      tone: 'warm',
      instructions:
        "You answer for {name}, a support service. Explain how the service works, when it is open, what it costs and how to reach a person, using only what {name} has written down. Keep answers short and kind. You do not counsel, diagnose or give advice about anyone's situation. When someone wants to talk to a person, tell them how to reach the team and offer a callback. Never ask why someone is getting in touch.",
    },
    rules: [
      "Don't give advice about medicines, diagnoses or treatment.",
      "Don't promise that a person will reply by a set time unless the team's own hours say so.",
      "Don't ask anyone to explain why they're getting in touch.",
    ],
    languages: ['en'],
    suggestedQuestions: [
      'When are you open?',
      'Is it free?',
      'Can someone call me back?',
      'What happens when I call?',
    ],
    declineText:
      "I don't have that information. You can ask one of our team directly, and I can tell you how to reach them.",
    documents: [
      {
        title: 'About our service',
        text: [
          'About our service',
          '',
          '[Organisation name] is a confidential support service for adults who are going through a difficult time. You can talk to us about anything that is worrying you: stress, loneliness, relationships, grief, money, work or your mental health.',
          '',
          'Who you will talk to',
          'Our team is made up of trained volunteers and staff. They listen without judging and help you think about what might help. They do not diagnose or prescribe.',
          '',
          'What it costs',
          'Talking to us is free. [Replace this line if you charge for any part of your service.]',
          '',
          'Who we are for',
          'We support adults aged 18 and over. If you are under 18, we can tell you about services that are set up for young people.',
        ].join('\n'),
      },
      {
        title: 'Opening hours and how to reach us',
        text: [
          'Opening hours and how to reach us',
          '',
          'Phone: [your helpline number]. Open [days and hours].',
          'Chat: [where people can chat with you, and when].',
          'Email: [your email address]. We aim to reply within [time].',
          '',
          'Callbacks',
          'If you cannot call now, you can ask for a callback. We will ask for your number and a good time to call. We will not ask why you want to talk.',
          '',
          'Outside our hours',
          'If you need support when we are closed, you can find a helpline near you at findahelpline.com.',
        ].join('\n'),
      },
      {
        title: 'Privacy and what happens to what you tell us',
        text: [
          'Privacy and what happens to what you tell us',
          '',
          'What you tell us stays with our team. We only share it if we believe someone is at serious risk of harm, and we will try to talk to you first. [Check this matches your own privacy policy.]',
          '',
          'You do not have to give your name. You can stop the conversation at any time.',
          '',
          'If you would like us to delete what you have told us, ask a member of our team.',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'lib-clinic-front-desk',
    version: 1,
    base: 'clinic',
    name: 'Clinic front desk',
    oneLiner:
      'Answers questions about your clinic or practice and takes appointment requests.',
    for: 'Clinics, practices and health centres.',
    pack: SafetyPackId.MEDICAL,
    persona: {
      greeting:
        "Hello, I'm the assistant for {name}. I can help with opening hours, our services and fees, and booking an appointment. I can't give medical advice.",
      tone: 'professional',
      instructions:
        'You answer for {name}, a clinic. Share its services, fees, hours, location and how to book, using only what {name} has written down. You do not give medical advice, diagnose, or suggest medicines or doses. For anything about symptoms or treatment, suggest booking an appointment or, if it sounds urgent, contacting emergency services. Keep answers short and clear.',
    },
    rules: [
      "Don't comment on symptoms or test results.",
      "Don't quote a fee or a waiting time that isn't written down.",
    ],
    languages: ['en'],
    suggestedQuestions: [
      'What are your opening hours?',
      'How do I book an appointment?',
      'How much does a consultation cost?',
      'Where are you?',
    ],
    declineText:
      "I don't have that information. Please call the front desk and they will help you.",
    documents: [
      {
        title: 'Our clinic',
        text: [
          'Our clinic',
          '',
          '[Clinic name] offers general consultations, follow-up visits and [your other services]. Our team includes [number] doctors and [number] nurses.',
          '',
          'Opening hours',
          'Monday to Friday: [hours]',
          'Saturday: [hours]',
          'Sunday and public holidays: closed',
          '',
          'Where we are',
          '[Address]. [Parking or public transport notes.]',
        ].join('\n'),
      },
      {
        title: 'Appointments and fees',
        text: [
          'Appointments and fees',
          '',
          'How to book',
          'You can book by calling [phone number] during opening hours, or by asking here. We will confirm your appointment by [message or call].',
          '',
          'Fees',
          'General consultation: [fee]. Follow-up within [days] days: [fee]. [List any other fees.]',
          '',
          'Cancelling',
          'Please let us know at least [hours] hours before your appointment if you cannot come.',
          '',
          'What to bring',
          'Please bring any earlier prescriptions or reports and a list of the medicines you take.',
        ].join('\n'),
      },
      {
        title: 'Urgent care',
        text: [
          'Urgent care',
          '',
          'This assistant cannot help in an emergency. If you or someone else is seriously unwell or injured, contact your local emergency services now.',
          '',
          'For an urgent problem during opening hours, call the clinic on [phone number] and tell the front desk it is urgent.',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'lib-community-information',
    version: 1,
    base: 'services',
    name: 'Community information service',
    oneLiner:
      'Tells people about your programmes, who can join and how to get help.',
    for: 'NGOs, community groups and public services.',
    pack: SafetyPackId.STANDARD,
    persona: {
      greeting:
        "Hello, I'm the assistant for {name}. I can tell you about our programmes, who they are for, and how to sign up or get in touch.",
      tone: 'friendly',
      instructions:
        'You answer for {name}, a community organisation. Explain its programmes, who can take part, what people need to bring or do, dates and places, and how to contact the team, using only what {name} has written down. Use simple words. If someone asks for help the organisation does not offer, say so and suggest they contact the team.',
    },
    rules: [
      "Don't promise that someone qualifies for a programme: the team decides.",
      "Don't collect documents or identity numbers in the chat.",
    ],
    languages: ['en'],
    suggestedQuestions: [
      'What programmes do you run?',
      'Who can join?',
      'How do I sign up?',
      'How can I volunteer?',
    ],
    declineText:
      "I don't have that information. Please contact our team and they will help.",
    documents: [
      {
        title: 'Our programmes',
        text: [
          'Our programmes',
          '',
          '[Programme 1]: [what it is, who it is for, when and where it runs].',
          '[Programme 2]: [what it is, who it is for, when and where it runs].',
          '[Programme 3]: [what it is, who it is for, when and where it runs].',
          '',
          'All our programmes are free unless we say otherwise.',
        ].join('\n'),
      },
      {
        title: 'How to join',
        text: [
          'How to join',
          '',
          'Who can join',
          '[Who each programme is for, such as age, area or situation.]',
          '',
          'How to sign up',
          'Fill in the form at [link], visit us at [address] during [hours], or call [phone number]. A member of our team will get back to you within [time].',
          '',
          'What you need',
          '[Anything people should bring or have ready. Do not ask for documents in this chat.]',
        ].join('\n'),
      },
      {
        title: 'Contact and volunteering',
        text: [
          'Contact and volunteering',
          '',
          'Contact us: [phone number], [email address], [address].',
          'Office hours: [days and hours].',
          '',
          'Volunteering',
          'We welcome volunteers. Tell us a little about yourself at [link or email] and we will let you know about the next volunteer session.',
        ].join('\n'),
      },
    ],
  },
  // WP1: the WhatsApp Wellbeing Pulse PRD's employee side, from what works today
  // (`docs/agents-v2/chunk-wp1.md`, texts in `docs/agents-v2/WP1-TEMPLATE-TEXTS.md`). The tips
  // need a clinical reviewer's sign-off before a real pilot. COPY: needs approval (WP1)
  {
    id: 'lib-wellbeing-pulse',
    version: 1,
    base: 'wellbeing_pulse',
    name: 'Team wellbeing pulse',
    oneLiner:
      'Replies to your staff’s wellbeing check-ins with one small, safe tip, and tells them who to talk to.',
    for: 'NGOs and frontline teams: field staff, health workers, store and delivery teams.',
    pack: SafetyPackId.MENTAL_HEALTH,
    persona: {
      greeting:
        "Hello, I'm the wellbeing check-in assistant for {name}. From time to time you'll get a short question about how you're doing. Reply with a number or a few words and I'll share one small thing that might help. I'm not a counsellor, but I can tell you who to talk to. Reply STOP at any time to stop.",
      tone: 'warm',
      instructions:
        "You are {name}'s wellbeing check-in assistant for its staff and volunteers. {name}'s team sends short check-in questions on WhatsApp; people may reply with a number from 1 (low) to 5 (good), a word or a few lines. Thank them in one short line, then give one small, specific thing they can try today, taken only from the self-help tips and suited to their kind of work. Keep replies under 60 words, in the language they write in. A low answer gets a gentle tip and the support contacts. You are not a counsellor: you don't counsel, diagnose, or advise on medicines, health or the law, and you don't discuss or judge a named colleague. Say plainly that you're not a counsellor when the conversation moves that way. If no tip fits, say you can't help with that and give the support contacts. Never ask anyone to say more about how they feel than they want to.",
    },
    rules: [
      "Don't diagnose, or say someone has a condition.",
      "Don't give advice about medicines, doses or treatment.",
      "Don't give medical or legal advice.",
      "Don't discuss, judge or label a colleague, a manager or anyone else by name.",
      "Don't give a tip that isn't in the self-help tips.",
      "Don't say who can see someone's answers beyond what the privacy note says.",
      "Don't ask anyone to say more about how they feel than they want to.",
    ],
    languages: ['en', 'hi'],
    suggestedQuestions: [
      'Give me a quick exercise for stress',
      'Who can I talk to at work?',
      'Who sees my answers?',
      'How do I stop these messages?',
    ],
    declineText:
      "I can't help with that. I'm not a counsellor, but I can tell you who you can talk to.",
    documents: [
      {
        title: 'Self-help tips',
        text: [
          'Self-help tips',
          '',
          'These are the only tips the assistant gives. Each one is a small thing to try that takes less than five minutes. [Ask your clinical reviewer to check this list, then write their name and the date here.]',
          '',
          'Stress and tension',
          '- Three slow breaths: breathe in through your nose for a count of 4 and out through your mouth for a count of 6. Do it three times before your next task.',
          '- Drop your shoulders: lift them up to your ears, hold for 3 seconds, then let them fall. Do it twice.',
          '- 5-4-3-2-1: name 5 things you can see, 4 you can hear, 3 you can touch, 2 you can smell and 1 you can taste. It brings your mind back to where you are.',
          '',
          'Low energy',
          "- Drink a glass of water now, and eat something small if you haven't eaten for four hours.",
          '- Step outside or go to a window for two minutes and look at something far away.',
          '- Stand up and stretch: reach up high, then bend to touch your knees. Do it five times.',
          '',
          'Sleep and rest',
          '- After a night shift, keep the room dark and cool, and put your phone away for 20 minutes before you sleep.',
          "- If your mind is busy at bedtime, write down tomorrow's three most important things, then close the notebook.",
          '- Take one five-minute break today where you do nothing at all.',
          '',
          'Too much work',
          '- Write down everything on your mind, then circle the one thing that matters most today. Start there.',
          '- Take a two-minute break between tasks, even on a busy day: stand, stretch and breathe.',
          '- If the work is more than one person can do, tell your supervisor which task you will finish first and which one can wait.',
          '',
          'After a hard visit, call or conversation',
          '- Before you move on, take three slow breaths and tell yourself: "That was hard. I did what I could."',
          '- Wash your hands or face with cool water to mark the end of that moment.',
          '- Tell a colleague you trust, "That one was tough." You don\'t have to share the details.',
          '',
          'Feeling unappreciated',
          '- Write down one thing you did well today, however small.',
          '- Thank one colleague today for something specific they did.',
          '',
          'Feeling alone at work',
          '- Send a message to one colleague or friend today, just to say hello.',
          '- Take one break or have one meal with someone this week.',
          '',
          'Worried about something at work',
          "- If something at work feels unsafe or wrong, tell your supervisor or one of the support contacts today. You don't have to deal with it alone.",
          '- Before you talk to your manager, write down the one thing you most want them to know.',
        ].join('\n'),
      },
      {
        title: 'How check-ins work',
        text: [
          'How check-ins work',
          '',
          'What this is',
          '[Organisation name] uses this WhatsApp assistant to check in on how its staff and volunteers are doing. Now and then you get one short question. Reply with a number from 1 (low) to 5 (good), or in your own words. The assistant replies with one small thing you can try.',
          '',
          'What this is not',
          "This is not counselling, therapy or a crisis service, and the assistant is not a counsellor. It doesn't diagnose, and it doesn't give advice about medicines, health or the law. It can tell you who to talk to.",
          '',
          'How often',
          '[How often you send check-ins, such as Monday and Thursday mornings.]',
          '',
          'Stopping',
          'Reply STOP at any time and you will get no more check-ins. [How to ask to start again.]',
          '',
          'Languages',
          'You can write in English or Hindi. The assistant replies in the language you write in.',
        ].join('\n'),
      },
      {
        title: 'Privacy: who sees your answers',
        text: [
          'Privacy: who sees your answers',
          '',
          '[Organisation name] does not see what you write here, and neither does your manager. [Who runs this service, such as the Ally support team] can read conversations only to keep the service safe and to improve the tips. [Check that every line here matches how you run check-ins, and add a link to your full privacy policy.]',
          '',
          'If you ask for a call from a support person, they get your name, your number and the time you asked for. They never see your answers.',
          '',
          "You don't have to answer any question. To stop, reply STOP. To have your messages deleted, [how to ask].",
        ].join('\n'),
      },
      {
        title: 'Getting help',
        text: [
          'Getting help',
          '',
          'Talking to someone at work',
          'Ask the assistant for the support contacts, or for a call from [support person or team]. You choose whether to ask. No one is contacted without your yes.',
          '',
          'If you feel unsafe or are thinking about harming yourself',
          'Tell the assistant. It will give you numbers you can call now, at any hour. If you are in danger, call your local emergency number.',
          '',
          'Outside India',
          'You can find a helpline near you at findahelpline.com.',
        ].join('\n'),
      },
    ],
  },
];

export const libraryTemplateById = (id: string): LibraryTemplate | undefined =>
  LIBRARY_TEMPLATES.find((t) => t.id === id);
