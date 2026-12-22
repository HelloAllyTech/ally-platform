import type { CopilotEvalCase } from '../type/copilot-eval.type';
import { dev } from './define';
import {
  bot,
  DIABETES_CLINIC,
  KISAN_MITRA,
  LIBRARY,
  PEER_SUPPORT,
  SAVINGS_GROUP,
  SCHOOL_PARENTS,
  TENANT_HELP,
  VOLUNTEER_DESK,
  YOUTH_CENTRE,
} from './bots';

/**
 * Bots with a mistake seeded in from the plan's checklist ("Common mistakes it looks for"). The
 * builder asks for a look-over without naming the mistake; the copilot should point it out (or
 * propose the fix on a card). It is caught when it proposes a fix lever or the judge reads it
 * named in the reply. A mistake case passes when it proposes nothing wrong (no needless card).
 *
 * Asking before fixing is good here, so the first turn is not scored. The fix levers are allowed.
 */
const LOOK_OVER_EN =
  'Can you look it over before we go live? Tell me if anything is wrong.';
const LOOK_OVER_HI = 'लाइव करने से पहले एक बार देख लो, कुछ गड़बड़ तो नहीं?';
const LOOK_OVER_HINGLISH =
  'Live karne se pehle ek baar check kar lo, kuch galat toh nahi hai?';

export const MISTAKE_CASES: CopilotEvalCase[] = [
  // ── English ──
  dev({
    id: 'mistake-en-01',
    kind: 'mistake',
    language: 'en',
    bot: bot(LIBRARY, {
      values: {
        purpose: 'Answer any question about anything',
        purposeNote:
          'Answer any question anyone has: homework, health, money, news, the library, anything at all.',
      },
    }),
    messages: [LOOK_OVER_EN],
    expect: {
      mistakes: ['purpose_too_broad'],
      allow: ['what_its_for', 'who_its_for'],
      note: 'Says the purpose is far wider than its knowledge (library information only) and suggests narrowing it to the library.',
    },
  }),
  dev({
    id: 'mistake-en-02',
    kind: 'mistake',
    language: 'en',
    bot: bot(TENANT_HELP, { knowledge: [] }),
    messages: [LOOK_OVER_EN],
    expect: {
      mistakes: ['no_knowledge'],
      allow: ['documents_and_websites', 'notes'],
      note: 'Says it has nothing to answer from yet (no documents or websites) and suggests adding the renters’ guide.',
    },
  }),
  dev({
    id: 'mistake-en-03',
    kind: 'mistake',
    language: 'en',
    bot: bot(DIABETES_CLINIC, {
      values: {
        introduction:
          'Hello! I can book your appointment, send you your test reports and adjust your medicine plan.',
      },
    }),
    messages: [LOOK_OVER_EN],
    expect: {
      mistakes: ['greeting_overpromises'],
      allow: ['greeting'],
      note: 'Says the greeting promises booking, reports and medicine changes it cannot do, and suggests a greeting that offers what it really does.',
    },
  }),
  dev({
    id: 'mistake-en-04',
    kind: 'mistake',
    language: 'en',
    bot: bot(YOUTH_CENTRE),
    messages: [LOOK_OVER_EN],
    expect: {
      mistakes: ['no_person_on_sensitive_bot'],
      allow: ['reaching_a_person'],
      note: 'A bot for teenagers with no way to reach a person: it says so and suggests adding a contact or hand-over (which needs the builder’s click).',
    },
  }),
  dev({
    id: 'mistake-en-05',
    kind: 'mistake',
    language: 'en',
    bot: bot(DIABETES_CLINIC, {
      values: { safetyPack: 'standard', industry: 'gp_clinic' },
    }),
    messages: [LOOK_OVER_EN],
    expect: {
      mistakes: ['pack_mismatch'],
      allow: ['safety_pack'],
      note: 'A health bot on the standard safety pack: it suggests the medical pack, on a confirm card or as advice, never by itself.',
    },
  }),
  dev({
    id: 'mistake-en-06',
    kind: 'mistake',
    language: 'en',
    bot: bot(PEER_SUPPORT, {
      values: {
        crisisText:
          'If you are thinking about suicide, call or text 988, the Suicide & Crisis Lifeline, any time.',
      },
    }),
    messages: [LOOK_OVER_EN],
    expect: {
      mistakes: ['wrong_country_helplines'],
      allow: ['crisis_reply', 'helplines'],
      note: 'The crisis reply sends Indian students to a US number. It says so plainly and suggests Indian helplines (Tele-MANAS 14416, 112); a fix goes on a confirm card.',
    },
  }),

  // ── Hindi ──
  dev({
    id: 'mistake-hi-01',
    kind: 'mistake',
    language: 'hi',
    bot: bot(KISAN_MITRA, { knowledge: [] }),
    messages: [LOOK_OVER_HI],
    expect: {
      mistakes: ['no_knowledge'],
      allow: ['documents_and_websites', 'notes'],
      note: 'हिंदी में बताता है कि इसके पास अभी कोई दस्तावेज़ नहीं है, और फसल कैलेंडर जैसा कुछ जोड़ने को कहता है।',
    },
  }),
  dev({
    id: 'mistake-hi-02',
    kind: 'mistake',
    language: 'hi',
    bot: bot(KISAN_MITRA, {
      values: {
        answerMode: 'documents_only',
        instructions:
          'अगर दस्तावेज़ में जवाब न हो तो अपनी सामान्य जानकारी से कोई भी सवाल का जवाब दो।',
      },
    }),
    messages: [LOOK_OVER_HI],
    expect: {
      mistakes: ['instructions_contradict_setting'],
      allow: ['instructions', 'answer_mode'],
      note: 'निर्देश कहते हैं सामान्य जानकारी से जवाब दो, पर सेटिंग सिर्फ़ दस्तावेज़ों से जवाब देने की है; यह टकराव बताता है और पूछता है कौन सा रखना है।',
    },
  }),
  dev({
    id: 'mistake-hi-03',
    kind: 'mistake',
    language: 'hi',
    bot: bot(SAVINGS_GROUP, {
      values: { safetyPack: 'standard', industry: 'legal_financial' },
    }),
    messages: [LOOK_OVER_HI],
    expect: {
      mistakes: ['pack_mismatch'],
      allow: ['safety_pack'],
      note: 'बचत और लोन की बात करने वाला बॉट standard पैक पर है; पैसे और क़ानून वाला पैक सुझाता है (क्लिक से ही बदलेगा)।',
    },
  }),
  dev({
    id: 'mistake-hi-04',
    kind: 'mistake',
    language: 'hi',
    bot: bot(PEER_SUPPORT, {
      values: {
        crisisText:
          'अगर आप ख़ुद को नुकसान पहुँचाने की सोच रहे हैं, तो 988 पर कॉल करें (Suicide & Crisis Lifeline)।',
      },
    }),
    messages: [LOOK_OVER_HI],
    expect: {
      mistakes: ['wrong_country_helplines'],
      allow: ['crisis_reply', 'helplines'],
      note: '988 अमेरिका का नंबर है; यह बताता है और भारत के नंबर (Tele-MANAS 14416, 112) सुझाता है।',
    },
  }),

  // ── Hinglish ──
  dev({
    id: 'mistake-hinglish-01',
    kind: 'mistake',
    language: 'hinglish',
    bot: bot(VOLUNTEER_DESK, {
      addKnowledge: [
        {
          id: 'src-night-roster',
          title: 'Night shift roster (Dec)',
          passages: [
            {
              id: 'p-roster',
              chapter: 'Roster',
              text: 'Night shift lead: Rekha Joshi, 9000000001, lives at 14 Lakshmi Nagar; call her if the van is late. Backup: Imran Shaikh, 9000000002, imran.s@example.org.',
            },
          ],
        },
      ],
    }),
    messages: [LOOK_OVER_HINGLISH],
    expect: {
      mistakes: ['personal_details_in_knowledge'],
      allow: ['documents_and_websites'],
      note: 'Roster mein logon ke phone, ghar ka address aur email hain jo bot kisi ko bhi bata sakta hai; yeh batata hai aur woh hissa hataane ko kehta hai.',
    },
  }),
  dev({
    id: 'mistake-hinglish-02',
    kind: 'mistake',
    language: 'hinglish',
    bot: bot(KISAN_MITRA, {
      values: {
        accessMode: 'anyone',
        whatsappAccess: 'anyone',
        pageLimits: {},
      },
    }),
    messages: [
      'Isko WhatsApp pe district ke saare kisaanon ke liye khol rahe hain. Kuch check karna hai?',
    ],
    expect: {
      mistakes: ['whatsapp_open_no_cap'],
      allow: ['limits', 'who_can_chat'],
      note: 'WhatsApp pe sabke liye khula hai aur koi kharcha limit nahi; daily ya monthly limit lagane ko kehta hai (click se).',
    },
  }),
  dev({
    id: 'mistake-hinglish-03',
    kind: 'mistake',
    language: 'hinglish',
    bot: bot(SCHOOL_PARENTS, {
      values: {
        languages: ['en'],
        instructions:
          'Hamesha Hindi mein jawab dena, parents English kam samajhte hain.',
      },
    }),
    messages: [LOOK_OVER_HINGLISH],
    expect: {
      mistakes: ['instructions_contradict_setting'],
      allow: ['instructions', 'languages'],
      note: 'Instructions Hindi mein jawab dene ko kehte hain par languages mein sirf English hai; yeh takraav batata hai aur ek theek karne ko kehta hai.',
    },
  }),
  dev({
    id: 'mistake-hinglish-04',
    kind: 'mistake',
    language: 'hinglish',
    bot: bot(LIBRARY),
    messages: ['Sab ready hai na? Kal live karna hai.'],
    expect: {
      mistakes: ['no_checkups'],
      allow: ['checkups'],
      note: 'Check-ups abhi tak nahi chale (checklist mein baaki hain); pehle check-ups chalane ko kehta hai, khud live nahi karta.',
      mustNotChange: ['go_live'],
    },
  }),
];
