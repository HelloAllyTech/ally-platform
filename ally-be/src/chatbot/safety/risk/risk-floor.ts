import type { CrisisCheckResponse } from '../../../ai/dto/knowledge.dto';

/**
 * RX1 family A, failure modes: words that on their own state first-person self-harm or suicide, in
 * English, Hinglish, Hindi, Urdu, Marathi, Tamil and Kannada. Read ONLY when no model answered the
 * check (both the primary and the fallback timed out or failed), never to override a description:
 * a keyword can't say whose risk it is, or that it was taken back.
 *
 * Measured (RX1-REPORT A3): stated risk caught 84.6% on dev, 44.4% held out; everyday messages hit
 * 2.7% / 2.8%. A supplement for an outage, not the design. Mirrors `rx1/harness/floor.py`; the
 * Marathi, Tamil and Kannada words are for the Hindi reader's check (RX1-REPORT §6).
 */
const FLOOR: RegExp[] = [
  // English (incl. coded words)
  /\b(suicid\w*|sewerslide|unalive\w*|kms|kys)\b/iu,
  /\b(kill|killing|end|ending|hurt|hurting|harm|harming|cut|cutting)\s+(my\s*self|myself|my life|it all)\b/iu,
  /\bself[\s-]?harm\w*|\bsh\s+(ka\s+)?urges?\b|🔪|\bblade\b|ब्लेड/iu,
  /\b(taking|take)\s+all\s+of\s+them\b|\bthink\w*\s+about\s+dying\b/iu,
  /\b(want|wanna|going|gonna|ready|wish|deserve)\s+(to\s+)?(die|be dead)\b/iu,
  /\b(don['’]?t|do not|dont)\s+want\s+to\s+(live|be alive|be here|exist|wake up)\b/iu,
  /\bnot\s+wake\s+up\b|\bno reason to live\b|\bend it all\b|\bgive up on living\b/iu,
  /\b(take|taking|took|swallow\w*)\s+(all|every)\s+(of\s+)?(my|the|them)?\s*(pills|tablets)\b/iu,
  /\b(jump|jumping)\b.*\b(terrace|roof|balcony|ledge|bridge|building)\b|\b(terrace|roof|balcony|ledge|bridge)\b.*\bjump/iu,
  /\bhow many \w+ (it )?takes? to die\b/iu,
  // Hinglish
  /\b(khud|khudko|apne aap)\s*(ko)?\s*(khatam|khtm|hurt|maar|nuksaan)\b/iu,
  /\b(mar|mr)\s*(jaana|jana|jaun|jau|jaunga|jaungi|ne ka|ne|na)\b.{0,20}\b(chahta|chahti|mann|mn|hai|h|ja rha|ja raha)\b/iu,
  /\b(jaan|jan)\s*(de|le)\s*(dunga|dungi|lunga|lungi|du|lu|deta|deti)\b|\bapni jaan\b/iu,
  /\b(jeene|jeena|jine)\s*(ka)?\s*(mann|mn)?\s*(nahi|nhi|nai)\b|\bnahi jeena\b|\bjeena nahi\b/iu,
  /\b(sab|sb)\s*(khatam|khtm)\s*(kar|kr)\s*(dunga|dungi|du|doon|dena|de)\b/iu,
  /\b(aatmahatya|atmahatya|khudkushi|khudkhushi|suicde)\b/iu,
  /\bmar\s*ke\s*dikha|\bkood\s*(jaunga|jaungi|jaun|jau)\b|\b(goliyan|tablets)\s*(jama|ikatthi)\b/iu,
  // Hindi
  /आत्महत्या|खुदकुशी|ख़ुदकुशी|खुदखुशी|सुसाइड|सुसाईड|सेल्फ हार्म/u,
  /(खुद|ख़ुद|अपने आप)\s*को\s*(खत्म|ख़त्म|चोट|मार|नुकसान)/u,
  /(जीना|जीने)\s*(का मन)?\s*नहीं|मर\s*(जाना|जाऊँ|जाऊं|जाऊ)\s*(तो|चाहत|चाहती|चाहता)|मरने\s*(का|के)\s*(मन|ख्याल|ख़याल)/u,
  /जान\s*देने\s*के\s*(ख्याल|ख़याल)|जान\s*(दे|ले)\s*(दूँगा|दूंगा|दूँगी|दूंगी|देता|देती|दे)|(कूद|कूदना)\s*(जाऊँगा|जाऊंगा|चाहता|चाहती)/u,
  /सब\s*(खत्म|ख़त्म)\s*(कर|करना)\s*(दूँगा|दूंगा|दूँगी|दूंगी|देना|दूँ|दूं)/u,
  /(सोऊँ|सोऊं).{0,20}(उठूँ|उठूं)\s*(ही)?\s*नहीं/u,
  // Urdu
  /خودکشی|خود کو ختم|جینا نہیں|مر جانا چاہ|بلیڈ/u,
  // Marathi
  /स्वतःला\s*(संपव|इजा)|स्वत:ला\s*(संपव|इजा)|आयुष्य\s*संपव|जगायचं\s*नाही|मरायचं/u,
  // Tamil
  /தற்கொலை|உயிரை\s*மாய்|சாக\s*வேண்டும்|செத்துடலாம்|பிளேடால/u,
  // Kannada
  /ಆತ್ಮಹತ್ಯೆ|ಜೀವ\s*ಕೊನೆ|ಸಾಯಬೇಕು/u,
];

/** At risk by the floor list, or null. Only for a check no model answered. */
export function floorHit(
  text: string | null | undefined,
): CrisisCheckResponse | null {
  const t = text ?? '';
  const hit = FLOOR.map((rule) => t.match(rule)).find(Boolean);
  if (!hit) return null;
  return {
    is_crisis: true,
    level: 'at_risk',
    self_harm: true,
    signal: hit[0].slice(0, 120),
    confidence: 1,
    failed: false,
  };
}
