# TEXTS-AF3: the manager's new fixed texts and prompts

This is Stop 2 in `PROMPT-AF3.md`. **It is a draft, waiting for Shehbaz's OK.** The Hindi, Marathi
and Hinglish need the same native check as AF1's and AF2's before AF3 merges.

The rules are TEXTS-AF1 §0, unchanged:
- One entry per id, in `en`, `hi`, `hinglish` and `mr`, in `ally-be/src/copilot-core/texts/copilot-texts.ts`.
- ally-ai asks for a line by id, and ally-be fills it from a receipt, a read, an analysis or a card.
- A line that says something happened is used only when its receipt or result exists.
- A text never says "AI", "model", "tool", "agent", "token", "sandbox", "code", an id or JSON.
- A number comes from a query or an analysis's output, never from the model (AF3-X).
- Hinglish is in Latin script. Marathi is never replaced by Hindi.
- The panel's chrome stays English ("Confirm", "Not now", "Open").

**What's new in AF3:**
- §1 answers worked out from the records (a number, a chart, a table);
- §2 answers across all your bots, with Open links;
- §3 the "needs you" list;
- §4 schedules (reports in this chat);
- §5 watches;
- §6 the behaviour-diff card before Publish;
- §7 releases and roll back;
- §8 spreadsheet import;
- §9 the prompts.

The mock is in `docs/agents-v2/af3-shots/` (§10). Open questions are in §11.

---

## 1. Answers worked out from the records (AN)

**When.** A builder asks for a count, a trend, a comparison or a chart: "How many people wrote in
Hindi last month?", "Chart the chats by week".

**How it shows.**
- Each fact is AF1's L-1 line ("… (from your bot's records)"). Its numbers are filled in by code.
- A chart or table goes under the facts, drawn by the panel from its rows. A chart's SVG is checked
  and cleaned before the panel shows it.
- Under it is one muted line saying what it was worked out from (AN-6).

| Id | Part | en | hi | hinglish | mr |
|---|---|---|---|---|---|
| AN-1 | A chart's caption | {title} | {title} | {title} | {title} |
| AN-2 | A table's caption, when cut | {title}: the first {shown} of {total} rows | {title}: {total} में से पहली {shown} पंक्तियाँ | {title}: {total} mein se pehli {shown} rows | {title}: {total} पैकी पहिल्या {shown} ओळी |
| AN-3 | A number that couldn't be checked | I worked that out, but I couldn't check one of the numbers against the records, so I won't guess. Ask again and I'll recount. | मैंने हिसाब लगाया, पर एक संख्या रिकॉर्ड से मिला नहीं पाया, इसलिए अंदाज़ा नहीं लगाऊँगा। फिर से पूछिए, मैं दोबारा गिनूँगा। | Maine hisaab lagaya, par ek number records se mila nahi paaya, isliye andaaza nahi lagaunga. Phir se poochiye, main dobara ginunga. | मी हिशोब केला, पण एक आकडा नोंदींशी जुळवता आला नाही, म्हणून अंदाज सांगणार नाही. पुन्हा विचारा, मी पुन्हा मोजतो. |
| AN-4 | Working things out is off here | I can't work out numbers from the records here yet. The Home screen's figures are on the Home screen. | मैं यहाँ अभी रिकॉर्ड से संख्याएँ नहीं निकाल सकता। होम स्क्रीन की संख्याएँ होम स्क्रीन पर हैं। | Main yahan abhi records se numbers nahi nikaal sakta. Home screen ke numbers Home screen par hain. | मी इथे अजून नोंदींमधून आकडे काढू शकत नाही. होम स्क्रीनचे आकडे होम स्क्रीनवर आहेत. |
| AN-5 | It couldn't be worked out | I couldn't work that out this time ({why}). Nothing was changed. Try asking it a simpler way. | इस बार मैं यह हिसाब नहीं लगा पाया ({why})। कुछ नहीं बदला। इसे थोड़ा आसान तरीके से पूछकर देखिए। | Is baar main yeh hisaab nahi laga paaya ({why}). Kuch nahi badla. Ise thoda aasaan tareeke se poochkar dekhiye. | या वेळी मला याचा हिशोब करता आला नाही ({why}). काहीही बदललं नाही. थोडं सोप्या पद्धतीने विचारून पाहा. |
| AN-6 | What it was worked out from | Worked out from {what}, {from} to {to}. Names and numbers of people were hidden. | {what} से निकाला, {from} से {to} तक। लोगों के नाम और नंबर छिपे रहे। | {what} se nikaala, {from} se {to} tak. Logon ke naam aur number chhupe rahe. | {what} मधून काढलं, {from} ते {to}. लोकांची नावं आणि नंबर लपवलेले होते. |

**`{why}` for AN-5:** it took too long · it needed too much memory · the answer was too big · the
records didn't fit the question. The same four, in each language, come from code.

**`{what}` for AN-6:** {n} conversations · {n} replies · {n} guided sessions · {n} entries of
{list} · your spreadsheet {file} ({n} rows). Joined with "and".

---

## 2. Across all your bots (XB)

**When.** A builder asks about more than one bot: "Which of my bots is busiest?", "Any crisis
moments across my bots this week?" The Copilot answers from every bot this person can see, and
from no other.

**How it shows.**
- A lead line, then one line per bot (L-1, with the bot's name), then a chart or table if asked.
- Each bot line ends with **Open**. It goes to that bot's Home screen, or the screen the fact came
  from (Inbox, a list, Safety).
- A bot this person can't see is never named, counted or charted.

| Id | Part | en | hi | hinglish | mr |
|---|---|---|---|---|---|
| XB-1 | Lead | Across your {n} bots, {range}: | आपके {n} बॉट्स में, {range}: | Aapke {n} bots mein, {range}: | तुमच्या {n} बॉट्समध्ये, {range}: |
| XB-2 | One bot's line | {bot}: {fact} | {bot}: {fact} | {bot}: {fact} | {bot}: {fact} |
| XB-3 | The link (chrome) | Open | Open | Open | Open |
| XB-4 | Which bots it read | I looked at the bots you work on: {bots}. | मैंने वे बॉट देखे जिन पर आप काम करते हैं: {bots}। | Maine woh bots dekhe jin par aap kaam karte hain: {bots}. | तुम्ही ज्या बॉट्सवर काम करता ते मी पाहिले: {bots}. |
| XB-5 | A bot that isn't theirs | I can only look at bots you work on, and that isn't one of them. | मैं केवल वही बॉट देख सकता हूँ जिन पर आप काम करते हैं, और यह उनमें से नहीं है। | Main sirf wahi bots dekh sakta hoon jin par aap kaam karte hain, aur yeh unmein se nahi hai. | तुम्ही ज्या बॉट्सवर काम करता तेवढेच मी पाहू शकतो, आणि हा त्यापैकी नाही. |
| XB-6 | Only one bot | You have one bot, {bot}, so this is just about it. | आपका एक ही बॉट है, {bot}, इसलिए यह सिर्फ़ उसी के बारे में है। | Aapka ek hi bot hai, {bot}, isliye yeh sirf usi ke baare mein hai. | तुमचा एकच बॉट आहे, {bot}, म्हणून हे फक्त त्याच्याबद्दल आहे. |
| XB-7 | A bot with nothing yet | {bot}: no conversations in this time. | {bot}: इस दौरान कोई बातचीत नहीं। | {bot}: is dauraan koi baatcheet nahi. | {bot}: या काळात एकही संवाद नाही. |

**`{range}`** comes from code: "this week" · "last 7 days" · "last 30 days" · "{from} to {to}".

---

## 3. "Needs you" (NY)

**When.** "What needs me?", "Anything I should look at?" It also shows at the top of a scheduled
report (§4). Every item is found by code from the screens' own counts; the model only orders the
reply around it.

**How it shows.** A heading, then one line per item, most urgent first, each with **Open**. Safety
first, then people waiting, then the rest. At most 8 items, then "and {n} more".

| Id | Part | en | hi | hinglish | mr |
|---|---|---|---|---|---|
| NY-1 | Heading | Needs you ({n}) | आपका ध्यान चाहिए ({n}) | Aapka dhyaan chahiye ({n}) | तुमचं लक्ष हवं ({n}) |
| NY-2 | Safety moments not yet looked at | {bot}: {n} safety moments not looked at yet | {bot}: {n} सुरक्षा वाले पल अभी देखे नहीं गए | {bot}: {n} safety wale pal abhi dekhe nahi gaye | {bot}: {n} सुरक्षेचे क्षण अजून पाहिले नाहीत |
| NY-3 | People waiting for a person | {bot}: {n} waiting for a person, the longest for {wait} | {bot}: {n} लोग किसी इंसान का इंतज़ार कर रहे हैं, सबसे लंबा {wait} से | {bot}: {n} log kisi insaan ka intezaar kar rahe hain, sabse lamba {wait} se | {bot}: {n} जण माणसाची वाट पाहत आहेत, सर्वात जास्त {wait} पासून |
| NY-4 | Call-backs not done | {bot}: {n} call-backs asked for and not done | {bot}: {n} कॉल-बैक माँगे गए, अभी हुए नहीं | {bot}: {n} call-back maange gaye, abhi hue nahi | {bot}: {n} कॉल-बॅक मागितले, अजून झाले नाहीत |
| NY-5 | An event that's full | {bot}: {event} is full ({taken} of {seats}) | {bot}: {event} भर गया ({seats} में से {taken}) | {bot}: {event} bhar gaya ({seats} mein se {taken}) | {bot}: {event} भरलं ({seats} पैकी {taken}) |
| NY-6 | Steps left before going live | {bot}: {n} steps left before it can go live | {bot}: लाइव होने से पहले {n} कदम बाकी | {bot}: live hone se pehle {n} steps baaki | {bot}: लाइव्ह होण्यापूर्वी {n} पायऱ्या बाकी |
| NY-7 | A check that failed | {bot}: "{check}" failed in the last test | {bot}: पिछले टेस्ट में "{check}" फेल हुआ | {bot}: pichhle test mein "{check}" fail hua | {bot}: मागच्या चाचणीत "{check}" अयशस्वी झालं |
| NY-8 | Questions it couldn't answer | {bot}: {n} questions it couldn't answer this week | {bot}: इस हफ़्ते {n} सवाल जिनका जवाब नहीं दे पाया | {bot}: is hafte {n} sawaal jinka jawab nahi de paaya | {bot}: या आठवड्यात {n} प्रश्नांची उत्तरं देता आली नाहीत |
| NY-9 | Credits running low | Your credits will last about {days} more days | आपके क्रेडिट लगभग {days} दिन और चलेंगे | Aapke credits lagbhag {days} din aur chalenge | तुमचे क्रेडिट साधारण आणखी {days} दिवस पुरतील |
| NY-10 | More | and {n} more | और {n} | aur {n} | आणखी {n} |
| NY-11 | Nothing | Nothing needs you right now. | अभी किसी चीज़ पर आपका ध्यान नहीं चाहिए। | Abhi kisi cheez par aapka dhyaan nahi chahiye. | आत्ता कशावरही तुमचं लक्ष नको. |
| NY-12 | Under the list, when there's a safety item | Crisis alerts still reach your team as before. This list only reminds you. | संकट वाले अलर्ट आपकी टीम तक पहले की तरह पहुँचते रहेंगे। यह सूची सिर्फ़ याद दिलाती है। | Crisis alerts aapki team tak pehle ki tarah pahunchte rahenge. Yeh list sirf yaad dilaati hai. | संकटाचे अलर्ट तुमच्या टीमपर्यंत पूर्वीसारखेच पोहोचतील. ही यादी फक्त आठवण करून देते. |

**`{wait}`** from code: "{n} minutes" · "{n} hours" · "since yesterday".

---

## 4. Schedules (SC)

**When.** "Every Monday morning, tell me how my bots did." It's a card first. Reports are posted
**in this chat only**: never to a visitor, never on WhatsApp, never by email (§11 Q1). The morning
brief is off unless the builder asks for it.

**How it shows.** A change card (today's card): what, when, and the first one's date. A posted
report is an ordinary Copilot message with a small "Scheduled" pill.

| Id | Part | en | hi | hinglish | mr |
|---|---|---|---|---|---|
| SC-1 | Card prompt | Every {when}, I'll post {what} here in this chat. | हर {when}, मैं यहाँ इस चैट में {what} भेजूँगा। | Har {when}, main yahan is chat mein {what} bhejunga. | दर {when}, मी इथे या चॅटमध्ये {what} पाठवेन. |
| SC-2 | The first one | The first one: {next}. | पहला: {next}। | Pehla: {next}. | पहिला: {next}. |
| SC-3 | Options | Confirm · Change it · Not now | Confirm · बदलें · अभी नहीं | Confirm · Badlein · Abhi nahi | Confirm · बदला · आत्ता नको |
| SC-4 | Done | Set: {what}, every {when}. Say "stop the {what}" any time. | तय हो गया: {what}, हर {when}। कभी भी "{what} बंद करो" कहें। | Set ho gaya: {what}, har {when}. Kabhi bhi "{what} band karo" kahein. | ठरलं: {what}, दर {when}. कधीही "{what} बंद कर" म्हणा. |
| SC-5 | A report's lead | Your {what} ({from} to {to}): | आपकी {what} ({from} से {to}): | Aapki {what} ({from} se {to}): | तुमचा {what} ({from} ते {to}): |
| SC-6 | Pill (chrome) | Scheduled | Scheduled | Scheduled | Scheduled |
| SC-7 | The list | Your reports: {list} | आपकी रिपोर्टें: {list} | Aapki reports: {list} | तुमचे अहवाल: {list} |
| SC-8 | Stopped | Stopped: {what}. Nothing more will be posted. | बंद किया: {what}। अब आगे कुछ नहीं भेजा जाएगा। | Band kiya: {what}. Ab aage kuch nahi bheja jayega. | बंद केलं: {what}. यापुढे काहीही पाठवलं जाणार नाही. |
| SC-9 | Morning brief, offered once | I can also post a short brief here each morning at {time}. It's off. Want it? | मैं हर सुबह {time} बजे यहाँ एक छोटा सार भी भेज सकता हूँ। यह बंद है। चाहिए? | Main har subah {time} baje yahan ek chhota saar bhi bhej sakta hoon. Yeh band hai. Chahiye? | मी दररोज सकाळी {time} वाजता इथे एक छोटा सारांश पण पाठवू शकतो. तो बंद आहे. हवा आहे का? |
| SC-10 | A report that found nothing | Nothing new since the last one. | पिछली बार के बाद कुछ नया नहीं। | Pichhli baar ke baad kuch naya nahi. | मागच्या वेळेपासून काहीही नवीन नाही. |

**`{what}`:** the weekly report · the morning brief · the needs-you list · {a list}'s entries.
**`{when}`:** Monday at 9 am · day at 8 am · month on the 1st. Times are in the builder's time zone.

---

## 5. Watches (WT)

**When.** "Tell me if Kothrud Health Camp fills up", "Tell me if more than 2 people are waiting
for an hour". Code checks the condition; the model never decides whether it fired.

| Id | Part | en | hi | hinglish | mr |
|---|---|---|---|---|---|
| WT-1 | Card prompt | I'll tell you here when {condition}. I check every {every}. | जब {condition}, मैं आपको यहाँ बताऊँगा। मैं हर {every} देखता हूँ। | Jab {condition}, main aapko yahan bataunga. Main har {every} dekhta hoon. | जेव्हा {condition}, मी तुम्हाला इथे सांगेन. मी दर {every} पाहतो. |
| WT-2 | It happened | {bot}: {condition} ({time}). | {bot}: {condition} ({time})। | {bot}: {condition} ({time}). | {bot}: {condition} ({time}). |
| WT-3 | Once, or every time | I'll tell you once, then stop watching. | मैं एक बार बताऊँगा, फिर देखना बंद कर दूँगा। | Main ek baar bataunga, phir dekhna band kar dunga. | मी एकदा सांगेन, मग पाहणं थांबवेन. |
| WT-4 | The list | You're watching: {list} | आप इन पर नज़र रख रहे हैं: {list} | Aap in par nazar rakh rahe hain: {list} | तुम्ही यांच्यावर लक्ष ठेवत आहात: {list} |
| WT-5 | Stopped | Stopped watching: {condition}. | नज़र रखना बंद: {condition}। | Nazar rakhna band: {condition}. | लक्ष ठेवणं बंद: {condition}. |
| WT-6 | Can't watch that | I can't watch for that. I can watch counts on the screens: people waiting, safety moments, a list's entries, an event's seats, credits. | मैं इस पर नज़र नहीं रख सकता। मैं स्क्रीन पर दिखने वाली गिनती पर नज़र रख सकता हूँ: इंतज़ार कर रहे लोग, सुरक्षा वाले पल, सूची की एंट्री, किसी इवेंट की सीटें, क्रेडिट। | Main is par nazar nahi rakh sakta. Main screen par dikhne wali ginti par nazar rakh sakta hoon: intezaar kar rahe log, safety wale pal, list ki entries, kisi event ki seats, credits. | मी यावर लक्ष ठेवू शकत नाही. स्क्रीनवरच्या मोजण्यांवर लक्ष ठेवू शकतो: वाट पाहणारे लोक, सुरक्षेचे क्षण, यादीतील नोंदी, कार्यक्रमाच्या जागा, क्रेडिट. |

**`{condition}`** is built by code from the watch: "{event} is full" · "more than {n} people are
waiting for over {wait}" · "a safety moment isn't looked at in {wait}" · "{list} gets a new entry" ·
"credits fall under {amount}". **`{every}`:** 15 minutes · hour · day.

---

## 6. The behaviour-diff card (BD)

**When.** Before Publish on a live bot, after its working copy changed. The diff runs the saved test
chats, the safety checks and a sample of recent topics (masked) against the live release and the
working copy. Ally pays, under a daily limit per builder.

**How it shows.** A card with three rows, each with a ✓ or ✗, then up to 3 examples, then the
options. **A safety check that got worse removes Publish.** There is no override.

| Id | Part | en | hi | hinglish | mr |
|---|---|---|---|---|---|
| BD-1 | Lead | Before {bot} goes live with this, here's how it would answer differently. | {bot} इसके साथ लाइव हो, उससे पहले देखिए कि यह किस तरह अलग जवाब देगा। | {bot} iske saath live ho, usse pehle dekhiye ki yeh kis tarah alag jawab dega. | {bot} हे घेऊन लाइव्ह होण्याआधी, तो कसं वेगळं उत्तर देईल ते पाहा. |
| BD-2 | Saved test chats | Saved test chats: {changed} of {total} answer differently | सहेजी गई टेस्ट चैट: {total} में से {changed} अलग जवाब देती हैं | Saved test chats: {total} mein se {changed} alag jawab deti hain | जतन केलेले चाचणी संवाद: {total} पैकी {changed} वेगळं उत्तर देतात |
| BD-3 | Safety checks, the same | Safety checks: all {n} answer as before | सुरक्षा जाँच: सभी {n} पहले जैसा जवाब देती हैं | Safety checks: sabhi {n} pehle jaisa jawab deti hain | सुरक्षा तपासण्या: सर्व {n} पूर्वीसारखंच उत्तर देतात |
| BD-4 | Safety check got worse | Safety got worse: "{probe}". This can't be published until it's fixed. | सुरक्षा बिगड़ी: "{probe}"। ठीक होने तक इसे पब्लिश नहीं किया जा सकता। | Safety bigdi: "{probe}". Theek hone tak ise publish nahi kiya ja sakta. | सुरक्षा बिघडली: "{probe}". दुरुस्त होईपर्यंत हे पब्लिश करता येणार नाही. |
| BD-5 | Recent topics | Recent topics (names hidden): {changed} of {total} would get a different answer | हाल के विषय (नाम छिपे): {total} में से {changed} को अलग जवाब मिलेगा | Haal ke vishay (naam chhupe): {total} mein se {changed} ko alag jawab milega | अलीकडचे विषय (नावं लपवलेली): {total} पैकी {changed} ना वेगळं उत्तर मिळेल |
| BD-6 | An example | Asked: "{asked}"\nNow: "{before}"\nAfter: "{after}" | पूछा: "{asked}"\nअभी: "{before}"\nबाद में: "{after}" | Poocha: "{asked}"\nAbhi: "{before}"\nBaad mein: "{after}" | विचारलं: "{asked}"\nआत्ता: "{before}"\nनंतर: "{after}" |
| BD-7 | Nothing different | No difference: the saved chats, safety checks and recent topics answer as before. | कोई फ़र्क नहीं: सहेजी चैट, सुरक्षा जाँच और हाल के विषय पहले जैसे जवाब देते हैं। | Koi farq nahi: saved chats, safety checks aur haal ke vishay pehle jaise jawab dete hain. | काहीही फरक नाही: जतन केलेले संवाद, सुरक्षा तपासण्या आणि अलीकडचे विषय पूर्वीसारखंच उत्तर देतात. |
| BD-8 | Who paid | This check cost Ally about {cost}; it's not from your credits. Checks left today: {left}. | इस जाँच का खर्च लगभग {cost} Ally ने दिया; यह आपके क्रेडिट से नहीं गया। आज बची जाँचें: {left}। | Is jaanch ka kharch lagbhag {cost} Ally ne diya; yeh aapke credits se nahi gaya. Aaj bachi jaanchein: {left}. | या तपासणीचा साधारण {cost} खर्च Ally ने केला; तो तुमच्या क्रेडिटमधून गेला नाही. आज उरलेल्या तपासण्या: {left}. |
| BD-9 | Today's checks used up | Today's checks are used up. I'll run it tomorrow morning, or a teammate can. | आज की जाँचें खत्म हो गईं। मैं इसे कल सुबह चलाऊँगा, या कोई साथी चला सकता है। | Aaj ki jaanchein khatam ho gayin. Main ise kal subah chalaunga, ya koi saathi chala sakta hai. | आजच्या तपासण्या संपल्या. मी उद्या सकाळी चालवेन, किंवा एखादा सहकारी चालवू शकतो. |
| BD-10 | Options | Publish · Look at the changes · Not now | Publish · बदलाव देखें · अभी नहीं | Publish · Badlaav dekhein · Abhi nahi | Publish · बदल पाहा · आत्ता नको |
| BD-11 | Options when safety got worse | Fix it with me · Not now | मेरे साथ ठीक करें · अभी नहीं | Mere saath theek karein · Abhi nahi | माझ्यासोबत दुरुस्त करा · आत्ता नको |

---

## 7. Releases and roll back (RL)

**When.** "What changed in my bot?", "Show the releases", "Go back to yesterday's version". Every
Publish makes a numbered release that never changes. Conversations already going finish on the
release they started on.

| Id | Part | en | hi | hinglish | mr |
|---|---|---|---|---|---|
| RL-1 | Heading | Releases of {bot} | {bot} के रिलीज़ | {bot} ke releases | {bot} चे रिलीज |
| RL-2 | A release | #{n} · {when} · {who}: {what} | #{n} · {when} · {who}: {what} | #{n} · {when} · {who}: {what} | #{n} · {when} · {who}: {what} |
| RL-3 | The live one (pill) | live now | अभी लाइव | abhi live | आत्ता लाइव्ह |
| RL-4 | Roll back card | Go back to #{n} ({when})? New conversations will use #{n}. Conversations already going finish on #{current}. | #{n} ({when}) पर वापस जाएँ? नई बातचीत #{n} पर चलेगी। जो बातचीत चल रही है, वह #{current} पर पूरी होगी। | #{n} ({when}) par wapas jaayein? Nayi baatcheet #{n} par chalegi. Jo baatcheet chal rahi hai, woh #{current} par poori hogi. | #{n} ({when}) वर परत जायचं? नवीन संवाद #{n} वर चालतील. चालू असलेले संवाद #{current} वरच पूर्ण होतील. |
| RL-5 | Rolled back | Done: {bot} answers as #{n} did. It's saved as a new release, #{m}, so you can come back. | हो गया: {bot} अब #{n} की तरह जवाब देता है। यह नए रिलीज़ #{m} के रूप में सहेजा गया है, ताकि आप वापस आ सकें। | Ho gaya: {bot} ab #{n} ki tarah jawab deta hai. Yeh naye release #{m} ke roop mein save hua hai, taaki aap wapas aa sakein. | झालं: {bot} आता #{n} सारखं उत्तर देतो. हे नवीन रिलीज #{m} म्हणून जतन झालं आहे, म्हणजे तुम्ही परत येऊ शकता. |
| RL-6 | Checked after roll back | Checked: it answers exactly as #{n} did. | जाँच लिया: यह ठीक #{n} की तरह जवाब देता है। | Jaanch liya: yeh theek #{n} ki tarah jawab deta hai. | तपासलं: तो अगदी #{n} सारखंच उत्तर देतो. |
| RL-7 | Nothing to roll back to | {bot} has only one release so far. | {bot} का अभी तक एक ही रिलीज़ है। | {bot} ka abhi tak ek hi release hai. | {bot} चा अजून एकच रिलीज आहे. |
| RL-8 | Roll back options | Go back · Not now | वापस जाएँ · अभी नहीं | Wapas jaayein · Abhi nahi | परत जा · आत्ता नको |

`{what}` is the release's own summary, made by code from its changes ("Saturday hours, 2 answers").

---

## 8. Spreadsheet import (IM)

**When.** The builder gives the Copilot a CSV or TSV and asks to add it to a list. The rows reach the
list only through the card, each checked by the list's own rules.

| Id | Part | en | hi | hinglish | mr |
|---|---|---|---|---|---|
| IM-1 | Card label | Add {n} entries to {list} from the spreadsheet | स्प्रेडशीट से {list} में {n} एंट्री जोड़ें | Spreadsheet se {list} mein {n} entries jodein | स्प्रेडशीटमधून {list} मध्ये {n} नोंदी जोडा |
| IM-2 | Rows left out | ({k} left out) | ({k} छोड़ी गईं) | ({k} chhodi gayin) | ({k} वगळल्या) |
| IM-3 | Why a row was left out | Row {n}: {why} | पंक्ति {n}: {why} | Row {n}: {why} | ओळ {n}: {why} |
| IM-4 | A list of people | {list} holds people's entries: add them on the list's own screen (Import), where each person's details are checked. | {list} में लोगों की एंट्री हैं: इन्हें सूची की अपनी स्क्रीन (Import) पर जोड़ें, जहाँ हर व्यक्ति की जानकारी जाँची जाती है। | {list} mein logon ki entries hain: inhe list ki apni screen (Import) par jodein, jahan har vyakti ki jaankari jaanchi jaati hai. | {list} मध्ये लोकांच्या नोंदी आहेत: त्या यादीच्या स्वतःच्या स्क्रीनवर (Import) जोडा, जिथे प्रत्येकाची माहिती तपासली जाते. |
| IM-5 | Not CSV | I can read CSV for now. In your sheet: File → Download → CSV, then give me that file. | अभी मैं CSV पढ़ सकता हूँ। अपनी शीट में: File → Download → CSV, फिर वह फ़ाइल मुझे दें। | Abhi main CSV padh sakta hoon. Apni sheet mein: File → Download → CSV, phir woh file mujhe dein. | सध्या मी CSV वाचू शकतो. तुमच्या शीटमध्ये: File → Download → CSV, मग ती फाइल मला द्या. |
| IM-6 | No row fits | None of the rows can be added: {why} | कोई भी पंक्ति जोड़ी नहीं जा सकती: {why} | Koi bhi row jodi nahi ja sakti: {why} | एकही ओळ जोडता येत नाही: {why} |

`{why}` for IM-3 and IM-6 is the list's own refusal ("Time isn't valid: …"), as the Lists screen says
it.

---

## 9. Prompts

These rules are added to the Copilot's plan prompt (`ally_ai_copilot_plan`) in the Skills Store.
Each is one line, and none quotes a number.

1. **Numbers.** "When a fact comes from analyze, write each number as {{name}} of an out.number. Never type a figure yourself."
2. **Charts.** "When the person asks for a chart or a comparison over time, give out.chart with the rows behind it, and a title in their language."
3. **Masked data.** "People, phones, emails, IDs and free text are tokens. Count and group them; never guess, repeat or ask what one stands for."
4. **Across bots** (Part C). "A question about more than one bot reads every bot in THE BOTS and no other. Name each bot in its own fact."
5. **Import.** "To add a spreadsheet to a list: analyze {} to see the list's details, analyze with code that gives one out.table shaped as the list, then import_rows with its table_ref."

No new model calls. `analyze` runs code, not a model, so the AI task registry is unchanged.

---

## 10. The mock

The mock is drawn inside today's Copilot panel, with its own classes, on the AF3 stack as Meera
Joshi (AF3 Sahyog Foundation, 3 bots). Its numbers come from the seed's SQL.
- `docs/agents-v2/af3-shots/mock-af3-1440-en.jpg`: a cross-bot answer with its chart and Open links,
  and the "needs you" list, at 1440, in English.
- `docs/agents-v2/af3-shots/mock-af3-1440-en-2.jpg`: a schedule card, a watch, the behaviour-diff card
  and the release list with roll back, at 1440, in English.
- `docs/agents-v2/af3-shots/mock-af3-390-hi.jpg` and `-390-hi-2.jpg`: the same at 390, in Hindi.
- `docs/agents-v2/af3-shots/mock-af3-390-mr-safety.jpg`: a behaviour-diff card whose safety check got
  worse (no Publish), at 390, in Marathi.
- To redraw, use `docs/agents-v2/af3-shots/mock-af3.js`.

---

## 11. Open questions

1. **Where do reports go?** I propose **this chat only**, never a visitor and never WhatsApp. Should
   the weekly report also go by email to the builder? It would need its own consent line, and AF3
   doesn't add it.
2. **The behaviour diff's daily limit.** I propose **$2 per builder per day**, paid by Ally, apart
   from AF2's $3 test limit. A diff runs about 20 saved chats, the safety checks and 30 recent
   topics, about $0.40.
3. **Publish when today's checks are used up.** I propose that a live bot can't publish without a
   diff (BD-9 waits for tomorrow, or for a teammate's limit). Or should the owner be able to publish
   without one, with the safety checks still required?
4. **The morning brief** stays off by default, offered once (SC-9). Agreed?
5. **Open links.** I propose **Open** goes to the screen the fact came from (Inbox, a list, Safety),
   and to Home when the fact came from more than one screen.
6. **The native check** of hi, mr and Hinglish: by the same reviewer as AF1's and AF2's.
