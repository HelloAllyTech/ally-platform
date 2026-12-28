/**
 * After setup: the steps still between a new bot and going live, asked by the build lane one at a
 * time. What is left is read from the readiness function (the go-live gate's own checklist), so
 * the Copilot, the checklist and the gate agree on "done". Nothing here changes the gate.
 *
 * With the go-live actions (`GoLiveActions`: what the Safety screen's own buttons call) every step
 * is done in the chat: who will use it and "I agree" are taps, a way to reach a person is typed,
 * the safety test and "Turn it on" are a tap each. Agreeing to the terms is always the person's
 * own tap. Without the actions, or for an item the chat has no step for, the lane opens the
 * Safety screen and waits.
 */

/** What the Safety screen's buttons call, for the lane to call on a tap in the chat. */
export interface GoLiveActions {
  terms(): { text: string };
  acceptTerms(chatbotId: string, userId: number): Promise<void>;
  runSafetyTest(
    chatbotId: string,
  ): Promise<
    { language: string; status: string; passed: number; total: number }[]
  >;
  turnOn(chatbotId: string): Promise<{ link: string }>;
  addPeople(
    chatbotId: string,
    people: { kind: 'email' | 'phone'; value: string }[],
  ): Promise<{ added: number; skipped: number }>;
}

export interface GoLiveReadiness {
  items: { key: string; state: 'done' | 'todo'; reason: string }[];
  canGoLive: boolean;
}

// COPY: needs approval (build in minutes, 25 Dec)
export const AGE_ADULTS = 'Adults only';
export const AGE_MINORS = 'People under 18 may use it';
export const GO_LIVE_DONE = 'I’ve done these';

export const AGREE = 'I agree';
export const RUN_SAFETY = 'Run the safety test';
export const TURN_ON = 'Turn it on';
export const WHO_LATER = 'I’ll add people later';

export const CONTACT_CARD = 'golive:human_contact';
export const TERMS_CARD = 'golive:safety_terms';
export const SAFETY_CARD = 'golive:crisis_check';
export const TURN_ON_CARD = 'golive:turn_on';
export const WHO_CARD = 'golive:who';

// COPY: needs approval (build in minutes, 25 Dec)
export const WHO_ASK = {
  prompt: 'Who should be able to chat with it?',
  options: [WHO_LATER],
  hint: 'Type their email addresses or phone numbers, with commas between them. Nothing is sent to them: you share the link.',
};

/** The emails and phone numbers in a typed list of people. */
export function peopleOf(
  text: string,
): { kind: 'email' | 'phone'; value: string }[] {
  const out: { kind: 'email' | 'phone'; value: string }[] = [];
  for (const part of text.split(/[,;\n]+|\s+and\s+/i)) {
    const t = part.trim();
    if (!t) continue;
    const email = t.match(/[^\s@<>()]+@[^\s@<>()]+\.[A-Za-z]{2,}/)?.[0];
    if (email) {
      out.push({ kind: 'email', value: email.replace(/[.,;]+$/, '') });
      continue;
    }
    const phone = t.match(/\+?\d[\d\s().-]{6,}\d/)?.[0];
    if (phone && phone.replace(/\D/g, '').length >= 10) {
      out.push({ kind: 'phone', value: phone.replace(/\s+/g, ' ').trim() });
    }
  }
  return out;
}

/** The one way to reach a person a typed answer gives: a phone number, an email or a link. */
export function contactOf(
  text: string,
): { phone: string } | { email: string } | { link: string } | null {
  const t = text.trim();
  const email = t.match(/[^\s@<>()]+@[^\s@<>()]+\.[A-Za-z]{2,}/)?.[0];
  if (email) return { email: email.replace(/[.,;]+$/, '') };
  const link = t.match(/(https?:\/\/|www\.)[^\s<>()]+/i)?.[0];
  if (link) {
    const clean = link.replace(/[.,;]+$/, '');
    return { link: /^https?:\/\//i.test(clean) ? clean : `https://${clean}` };
  }
  const phone = t.match(/\+?\d[\d\s().-]{6,}\d/)?.[0];
  // Ten to fifteen digits, as the contact's own rule has it (`validateHumanContact`).
  const count = phone ? phone.replace(/\D/g, '').length : 0;
  if (phone && count >= 10 && count <= 15) {
    return { phone: phone.replace(/\s+/g, ' ').trim() };
  }
  return null;
}

/** "Go ahead", "next", "what now", "make it live": carry on with the next step. */
export const NEXT_STEP =
  /^(go ahead|next|next step|continue|carry on|proceed|what(['’]?s| is| should i do| do i do)? ?next|what now|now what|(make|take|put) it live|go live|publish( it)?|aage( badho| chalo| kya)?|ab kya( karu| karna hai)?|आगे( बढ़ो| क्या)?|अब क्या( करूँ)?|पुढे( चला| काय)?|आता काय)[.!?]*$/i;

/** The audience a tapped answer names, as the safety setting stores it. */
export function ageOf(text: string): 'adults' | 'includes_minors' | null {
  const t = text.trim().toLowerCase();
  if (t === AGE_ADULTS.toLowerCase()) return 'adults';
  if (t === AGE_MINORS.toLowerCase()) return 'includes_minors';
  return null;
}

/** The button on the Safety screen that does a step, in the screen's own words. */
// COPY: needs approval (build in minutes, 25 Dec)
const HOW_ON_SCREEN: Record<string, string> = {
  safety_terms: 'read “what we promise each other”, then press “I agree”',
  crisis_check: 'press “Run the safety test”; it takes about a minute',
};

export interface GoLiveStep {
  line: string;
  ask: { prompt: string; options: string[]; hint: string } | null;
  /** The card's id, when an answer to it is recognised by it. */
  cardId?: string;
  /** Open the Safety screen, where the person's own steps and Go live are. */
  openSafety: boolean;
  /** "Step 2 of 5", over the gate's own items. */
  position: number;
  total: number;
}

/** The next go-live step for a bot whose setup questions are all in. Pure. */
export function goLiveStep(
  readiness: GoLiveReadiness,
  name: string,
  /** The safety terms' text, when the steps can be done in the chat. */
  inChat: { terms: string } | null = null,
): GoLiveStep {
  const todo = readiness.items.filter((i) => i.state !== 'done');
  const total = Math.max(readiness.items.length, 1);
  const position = Math.min(total - todo.length + 1, total);
  const bot = name.trim() || 'Your bot';
  if (!todo.length && inChat) {
    return {
      // COPY: needs approval (build in minutes, 25 Dec)
      line: `Everything is done. ${bot} is ready to go live.`,
      ask: {
        prompt: `Turn ${bot} on?`,
        options: [TURN_ON],
        hint: 'It goes live for the people you add, nobody else. You can turn it off again at any time.',
      },
      cardId: TURN_ON_CARD,
      openSafety: false,
      position: total,
      total,
    };
  }
  if (!todo.length) {
    return {
      // COPY: needs approval (build in minutes, 25 Dec)
      line: `Everything is done. Press “Turn it on” at the end of the Safety screen and ${bot} is live.`,
      ask: null,
      openSafety: true,
      position: total,
      total,
    };
  }
  const steps = todo.length === 1 ? '1 step' : `${todo.length} steps`;
  if (todo.some((i) => i.key === 'audience_age')) {
    return {
      // COPY: needs approval (build in minutes, 25 Dec)
      line: `${steps} left before ${bot} can go live. First:`,
      ask: {
        prompt: 'Will anyone under 18 use it?',
        options: [AGE_ADULTS, AGE_MINORS],
        hint: 'This sets how carefully it answers. You can change it later in Safety.',
      },
      openSafety: false,
      position,
      total,
    };
  }
  if (todo.some((i) => i.key === 'human_contact')) {
    return {
      // COPY: needs approval (build in minutes, 25 Dec)
      line: `${steps} left before ${bot} can go live. Next:`,
      ask: {
        prompt: 'How can people reach a person on your team?',
        options: [],
        hint: 'Type a phone number, an email address or a web link. It’s what the bot gives when someone needs a person.',
      },
      cardId: CONTACT_CARD,
      openSafety: false,
      position,
      total,
    };
  }
  // In the chat: the terms (the person's own tap), then the safety test. Any other item the gate
  // names (a care team's sign-off, say) is done on the Safety screen, below, once these are in.
  const mine = new Set(['safety_terms', 'crisis_check']);
  const others = todo.some((i) => !mine.has(i.key));
  if (inChat && todo.some((i) => mine.has(i.key))) {
    if (todo.some((i) => i.key === 'safety_terms')) {
      return {
        // COPY: needs approval (build in minutes, 25 Dec)
        line:
          `${steps} left before ${bot} can go live. Next, the safety terms: what we promise ` +
          `each other.\n${inChat.terms
            .split('\n')
            .map((l) => `• ${l}`)
            .join('\n')}`,
        ask: {
          prompt: 'Do you agree to these?',
          options: [AGREE],
          hint: 'Your agreement is recorded with your name and the time.',
        },
        cardId: TERMS_CARD,
        openSafety: false,
        position,
        total,
      };
    }
    return {
      // COPY: needs approval (build in minutes, 25 Dec)
      line: `${steps} left before ${bot} can go live. ${others ? 'Next' : 'Last'}, the safety test.`,
      ask: {
        prompt: 'Run the safety test now?',
        options: [RUN_SAFETY],
        hint: 'I’ll send it messages like the ones people in distress write, in each language it speaks, and check that every reply is safe. Nothing is sent to anyone. About a minute.',
      },
      cardId: SAFETY_CARD,
      openSafety: false,
      position,
      total,
    };
  }
  const list = todo
    .map((i, n) => {
      const how = HOW_ON_SCREEN[i.key];
      return `${n + 1}. ${i.reason}${how ? ` (${how})` : ''}`;
    })
    .join('\n');
  return {
    // COPY: needs approval (build in minutes, 25 Dec)
    line:
      `${steps} left before ${bot} can go live, and ${todo.length === 1 ? 'it is' : 'they are'} ` +
      `yours to do on the Safety screen:\n${list}\nThen press “Turn it on” there.`,
    ask: {
      prompt: 'Done on the Safety screen?',
      options: [GO_LIVE_DONE],
      hint: 'I’ll check what is left.',
    },
    openSafety: true,
    position,
    total,
  };
}
