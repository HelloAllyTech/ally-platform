# OX1 teardown: competitor builder screens

What three competitor builders show a business owner while they set up, change and test an
assistant, and what Good Bots should take from them. Research date: 8 December 2026. Sources:
public docs, help-centre articles, changelogs and YouTube transcripts only. No logged-in screens.

## How to read this

- **(V)** = verified. A linked public source says it.
- **(I)** = inferred. Our reading of the sources, or a judgement. Not stated by the vendor.
- **Not found publicly** = we looked and found no public source. It may still exist in the product.
- Links are reference tags like [A2]. The full URLs are listed under "Sources" at the end.

### Claims in the brief we could not confirm

The brief named some features. These had no public source we could find:

| Product | Claim in the brief | Status |
|---|---|---|
| AiSensy | Test replies show which skills were used and which pages grounded the answer | Not found publicly |
| AiSensy | A list of "questions customers will ask that it can't answer yet" | Not found publicly |
| AiSensy | FAQs answered exactly as written | Not found publicly. Only the **greeting** is documented as sent word-for-word [A2] |
| WATI Astra | "Approve once" / "Auto approve" modes | Not found publicly. Only a single **Approve** step is documented [W1][W5] |
| WATI Astra | Builder sends test messages itself | Not found publicly. Auto-generated **evaluation** test cases are documented [W2] |
| WATI Astra | Playground shows a knowledge-search step; "Improve response" button | Not found publicly |
| Botpress Viber | "Looks right / Needs work" feedback buttons | Not found publicly. Ratings are **Good / Acceptable / Poor** [B4][B7] |
| Botpress Viber | Pending-change count on the Publish button | Not found publicly. Publish shows a **change summary** [B5] |

These may be real but newer than the docs, or behind login. Treat them as unconfirmed.

---

## 1. AiSensy "WhatsApp AI Agents 2.0"

Launched 23 July 2026 as a full redesign of the AI agent builder [A1]. India-first, WhatsApp-only [A3].

### Layout

| Area | What it shows | Source |
|---|---|---|
| Left | Jump links: Business Profile, Voice, Skills, Knowledge, Actions, Settings | (V) [A2] |
| Centre | One long scrolling page with all six sections | (V) [A2] |
| Right | "Train your agent" chat panel, always visible while editing | (V) [A2] |
| Top bar | "Ready to go live" tracker (Business profile, Knowledge added, Skills configured; each turns green), "AI on" toggle, Test button, Published status, "Upgrade to go live" | (V) [A2] |

### How setup is grouped

- **Business Profile**: name, "What your business does" (AI-drafted from the website), greeting, Ground Rules (V) [A2].
- **Voice**: four presets (Friendly, Professional, Concise, Playful), an optional "Refine the voice" text box, and reply length Short / Medium / Long (V) [A2].
- **Skills**: jobs the agent does. Pre-built "FAQ / Support" and "Human Handoff". Custom skills via "Draft with AI". Each skill has "When it is used", "Information to collect" (question + contact field + Required), and connected APIs (V) [A2].
- **Knowledge**: Crawl a page, Upload files (PDF/DOC/DOCX/TXT/CSV, 50 MB, 30 PDF pages), Paste text (V) [A2].
- **Actions**: Business Actions (from the App Store), System Actions (`update_contact`, `search_knowledge`, `escalate_to_human`), Custom API Actions with a **Sensitivity** setting that decides whether the customer must confirm first (V) [A2].
- **Settings**: fallback message, up to three test numbers, handoff toggle, trigger phrases, handoff message, webhook (V) [A2].
- The doc explains the split in one line each: Knowledge = what it knows, Skills = what job it does, Actions = what it can do in other systems (V) [A2].

### First run and empty states

1. Enter website URL and your WhatsApp number. Click **Train Agent** (V) [A2].
2. The agent is **live on your test number at once**. The screen says "Your agent is live" while the crawl continues in the background (V) [A2].
3. Choose "Finish, I'll refine later" or "Continue setup" (V) [A2].
4. "What should your agent do?": FAQ/Support and Human Handoff are pre-ticked (V) [A2].
5. "Anything special it should know?": optional Ground Rules, with example text such as "Do not invent prices… Use only the information available in Knowledge" (V) [A2].
- Business Actions empty state says "No actions yet" (V) [A2].
- 500 free test messages, usage bar shown (V) [A2].

### How a change is made and approved

- You edit fields directly. There is no diff and no approve step (V, by absence in [A2]; I).
- Edits sit in a draft. **Publish** applies them. "Published" is separate from "live for all customers", which needs a paid pack (V) [A2].
- "Draft with AI" writes a custom skill; you review before **Add Skill** (V) [A2].

### How testing works

- **Train mode** answers from unpublished edits. **Live mode** answers from the published version. **New Chat** resets context (V) [A2].
- The help doc gives a 10-item test list, including "an unavailable answer" (fallback, not invention) and "Different languages… English, Hindi or Hinglish" (V) [A2].
- What each test reply shows (skills used, sources): **not found publicly**.

### What they do badly, and why

| Problem | Why it matters | Basis |
|---|---|---|
| One long scrolling page with six sections | Hard on a phone; owner loses place | (I) from layout in [A2] |
| Free-text "Refine the voice" and Ground Rules | A raw prompt box in disguise; owners write vague or risky rules | (I) from [A2] |
| Custom API Actions ask for cURL, auth, intent groups | Not for a non-technical owner; the doc itself says "ask your developer" | (V) [A2] |
| Hindi/Hinglish understood but replies only in English | Hurts Indian users | (V) third-party review [A3] |
| Pricing lists "long-term user memory" | No public detail on whether it is on by default | (V) [A3]; default not found |
| "Published" vs "live" vs "AI on" vs "Paused" | Four overlapping status words | (I) from [A2] |
| No safety layer beyond Ground Rules and "sensitive" handoff examples | Nothing for crisis or self-harm | (I) by absence in [A2] |

---

## 2. WATI "Astra" and "Astra Vibe"

Astra is WATI's separate AI-agent product for Web, WhatsApp, Instagram and Voice [W7][W1]. Astra Vibe
is the "unified agent builder": you describe the change, it rewrites the agent [W1].

### Layout

| Area | What it shows | Source |
|---|---|---|
| Left menu | **Agents** → "My agents" → "+ New agent" | (V) [W1] |
| Agent screen | Instructions, Knowledge source (Website / Document / Q&A), Branding (web only), Evaluation, Playground | (V) [W1][W2][W4] |
| Vibe chat | Natural-language box that edits instructions, variables, knowledge and actions | (V) [W1] |
| Playground | Text and voice tests, on the agent screen | (V) [W1][W5] |
| Exact column arrangement | Not found publicly | — |

### How setup is grouped

- **Template first**: pick a role (support, sales, lead qualification, booking), then channel (Web, WhatsApp or Instagram), then website URL → **Set up your agent** (V) [W1].
- One agent per channel. A deep-clone copies an agent to another channel in one click (V) [W1].
- **Instructions** are auto-filled from the role and are editable text (V) [W1].
- **Variables** collect and reuse customer details. **Knowledge sources** can be scoped in instructions ("search the help center first… if not available, escalate"). **Actions** connect HubSpot, Salesforce, Slack and similar (V) [W1].
- **Focused Search** picks the right knowledge source when the business has several domains (V) [W3].
- Q&A pairs: "the agent will then use these predefined answers when responding to similar customer questions". It does not say word-for-word (V) [W4].

### First run and empty states

- Website URL is required. Astra "will take a moment to apply the branding, understand the context, automatically apply smart defaults" (V) [W1].
- Vibe then proposes improved instructions from the URL; you approve them (V) [W1].
- Knowledge Q&A empty state: **"Add your first question"** (V) [W4].
- Upload shows a real-time progress bar (V) [W4].
- Demo claim: "from template to live in under 10 minutes" (V) [W5].

### How a change is made and approved

- Describe the change in plain language ("Make the agent greet users more warmly"). Vibe updates the instructions. "Review the final instructions and click **Approve**" (V) [W1][W5].
- From Evaluation: **Analyse results** → **View recommendation** → **Update instructions** → a "Review updated instructions" screen **highlights the proposed changes** and says what changed and why → **Accept** (V) [W2]. This is the closest thing to a diff we found.
- "Approve once" / "Auto approve": **not found publicly**.
- "Please ensure you save all the changes before testing" (V) [W1]. So there is a manual save step, separate from approve (I).

### How testing works

- **Playground**: chat or voice with the agent before deploying (V) [W1][W5]. Inbound and outbound test calls for voice (V) [W5][W7].
- **Evaluation**: test cases are generated automatically from the instructions when the agent is created. Categories include "standard query", "implied problem", "off-topic question". You can also upload a CSV or add cases by hand (V) [W2].
- Each result row shows Question, Category, Expected answer, AI response, efficiency score, Pass/Fail, and where the case came from (V) [W2]. Top-line scores: efficiency, accuracy, latency (V) [W2].
- Clicking a case shows why it passed or failed and the expected behaviour (V) [W2].
- Best-practice article tells owners to test "questions that are outside the agent's scope", "requests that should be refused" and handoff triggers, and to publish only after evaluation (V) [W3].
- Whether a playground reply shows the knowledge search step or sources: **not found publicly**.

### What they do badly, and why

| Problem | Why it matters | Basis |
|---|---|---|
| The thing you approve is the raw instruction text | Owner must read a prompt to judge it; "If the instructions feel overwhelming, don't worry" admits it | (V) quote [W1]; (I) judgement |
| One agent per channel, cloned by hand | Two copies drift apart; their own tips warn about this | (V) [W1][W3] |
| Save, Approve, Accept and Publish are separate steps | Easy to test an unsaved draft or forget to publish; their own "common mistakes" lists "forgetting to publish" | (V) [W1][W3] |
| "One continuous memory across all touch points" is the pitch | Memory is a headline, not an opt-in | (V) [W7]; (I) default |
| "Your customers won't know the difference between your AI and your best rep" | Hides that it is a bot | (V) [W7] |
| Score-led evaluation (efficiency %, accuracy %) | Numbers without meaning for an owner; no single metric guarantees behaviour, as their own article admits | (V) [W2][W3] |
| No public safety or crisis handling in the builder | Nothing for distress | (I) by absence |

---

## 3. Botpress Studio and Botpress Viber ("Vibe")

Botpress now has two builders. **Studio** is the older visual one with workflows, nodes and cards
[B8]. **Viber** is the new chat-first builder. **Vibe** is the builder agent inside Viber [B1].

### Layout (Viber)

| Area | What it shows | Source |
|---|---|---|
| Left nav | Overview, Preview, Build, Deploy, Monitor | (V) [B1] |
| Build | Instructions, Playbooks, Knowledge, Tools, Escalation | (V) [B1] |
| Monitor | Conversations, Simulations, Gaps | (V) [B1] |
| Vibe | Always available beside these areas; it knows which tab you are on | (V) [B1]; tab-awareness (V) [B7] |
| Preview | Its own nav item; chats with the working version | (V) [B4] |

### Layout (Studio, for contrast)

- Workflows, flow editor, nodes, cards, knowledge bases, tables, hooks, variables, version history (V) [B8].
- **Emulator** opens with Cmd/Ctrl+E. Shows inline logs (variable captured, waiting for input) and an inspect window with the LLM's input, output and steps (V) [B8].
- Studio is for builders comfortable with logic. Viber "does not use Studio nodes, cards, or visual workflows" (V) [B1].

### How setup is grouped

- **Instructions** in four tabs: **Identity** (role, scope), **Communication** (tone, style), **Memory** (what it keeps about a user across chats), **Safety** (boundaries) (V) [B2].
- **Playbooks**: procedures for one goal, with a trigger such as "When the customer asks about the product" and tool references (V) [B2][B7].
- A table tells you when to use Instructions and when to use a Playbook (V) [B2].
- **Knowledge**: Website, FAQs, Files, Web Search (V) [B3].
- **Web Search is on for the entire web by default** on new agents (V) [B3].
- **Escalation is off by default**. Turn on, describe "When to escalate", optional "Procedure before handoff" (V) [B2].
- Memory: "Enable user memory" toggle in the Memory tab. Default not stated (V toggle [B7]; default not found).
- A slash-command picker inserts tool or playbook references without internal IDs (V) [B2].

### First run and empty states

- "New agent" → tell Vibe who it helps, what it does, what it knows, what tools and handoff it needs (V) [B6].
- Vibe may ask follow-ups first (V) [B6]. A video shows it asking about role and coding comfort (V) [B7].
- Changelog: the builder now asks which support channels you use after it identifies the company, before you pick a use case (V) [B9].
- Build is animated: you watch it crawl pages (44 in the demo), create Webchat, and build "as a draft" (V) [B7].
- When something is missing, Vibe flags it (e.g. "set up access to your sales data") and you can defer it (V) [B7].
- New agents start with Webchat on (V) [B5]. Preview shows **"Updating Knowledge"** while sources index (V) [B3].

### How a change is made and approved

- Two ways: ask Vibe, or edit the Build screen directly (V) [B1][B2].
- Vibe shows which section it is editing. While it edits, the screen turns purple and **you cannot edit** until it is done (V) [B7].
- "Fix with Vibe" explains the cause and proposes a fix; you click **Apply the fix** (V) [B7].
- No line-by-line diff found publicly. The doc tells you to "Review the structured screen after a conversational edit so you know what will run" (V) [B2].
- **Working vs published**: Preview and Simulations use the working version; channels use the published one (V) [B1][B5].
- **Publish changes** shows enabled channels and a change summary; you can open the detailed list. Readiness hints are advisory and do not block (V) [B5].
- Daily build limit on the free tier (V) [B9].

### How testing works

- **Preview**: chat with the working version. Replies cite sources; you can open a tool call to see its input and output (V) [B3][B7].
- **Flag a wrong answer**: you say what was wrong, including which source, playbook or tool it should have used. It goes to Vibe. Viber then offers **Replay conversation** against the updated draft (V) [B4][B7].
- **Simulations**: "Question test" (one question, answer, cited sources, rated **Good / Acceptable / Poor**; later runs compare to your rating) and "Flow test" (a virtual user runs a multi-turn scenario through one Playbook, with mocked tools and pass conditions) (V) [B4]. Can generate tests from past conversations or a CSV (V) [B7].
- **Gaps**: weaknesses found automatically from feedback, ratings and other signals; each can be sent to Vibe and closed when fixed (V) [B4][B7].
- Diagnose-a-failure checklist: read transcript and rationale, check the playbook, the mocks, the evaluation, the sources (V) [B4].

### What they do badly, and why

| Problem | Why it matters | Basis |
|---|---|---|
| Open web search on by default | Answers can come from pages the owner never approved | (V) [B3]; (I) risk |
| Memory is a first-class instruction tab with a toggle | Easy to turn on without thinking about privacy | (V) [B2][B7] |
| Owner is locked out while Vibe edits | Feels like losing control; no way to stop mid-edit found | (V) [B7]; (I) |
| No real diff before a Vibe change lands in the draft | You must re-read whole screens to see what changed | (V) [B2]; (I) |
| Crawl pulls in noisy pages (promos, privacy policy) | Reviewer says you must check data quality yourself | (V) [B7] |
| Vibe's fix did not improve the answer in the demo | A confident "Apply the fix" that changes nothing erodes trust | (V) [B7] |
| English-first, developer words (Playbooks, MCP, HTTP tools) | Not for a non-technical owner on a phone | (I) |
| Fewer controls than Studio | Reviewer: fine to start, limited for complex agents | (V) [B7] |

---

## Side-by-side

| | AiSensy 2.0 | WATI Astra / Vibe | Botpress Viber |
|---|---|---|---|
| Test chat placement | Right panel, always visible [A2] | Playground on agent screen [W1] | Separate Preview area [B4] |
| Draft vs live | Train mode / Live mode [A2] | Save → Approve → Publish [W1][W3] | Working / published [B1] |
| Change by chat | Only "Draft with AI" for skills [A2] | Yes, main path [W1] | Yes, main path [B1] |
| Approve step | None | Approve; highlighted changes from evaluation [W1][W2] | "Apply the fix"; change summary at publish [B5][B7] |
| Auto tests | None found | Auto-generated eval cases [W2] | Question and flow tests, from chats or CSV [B4][B7] |
| Sources on test reply | Not found publicly | Not found publicly | Yes, cited sources [B3][B4] |
| Fix from a bad reply | Not found publicly | Analyse → recommend → update [W2] | Flag → Vibe → Replay [B4] |
| Readiness | 3-item tracker [A2] | Not found publicly | Advisory, non-blocking [B5] |
| Handoff default | On (pre-ticked) [A2] | Not found publicly | Off [B2] |
| Open web search | Not offered | Not found publicly | On by default [B3] |
| Hindi/Hinglish | Understands; replies English only [A3] | "30+ languages" claim [W7] | Not found publicly |

---

## What we adopt (patterns, not looks)

1. **Test chat always beside the setup.** Keep a test panel visible while editing, as AiSensy does,
   and collapse it to a tab on phones [A2].
2. **Draft and live, named plainly.** One switch on the test panel: "Your changes" vs "What customers
   see now" [A2][B1]. One status word in the header, not four.
3. **Live on the owner's own number in minutes.** Website/docs in, test on WhatsApp straight away,
   refine later [A2]. Fits our "assistant in minutes, then master" goal.
4. **Plain-language change requests, with a review step.** Owner says what to change; the builder
   shows the change in plain words (before/after per setting, not prompt text) and asks for one
   tap to approve [W1][W2].
5. **Explain the fix before applying it.** "Here is why it went wrong, here is what I'll change"
   [B7]. Then re-run the same chat against the draft ("Replay") so the owner sees the difference [B4].
6. **Flag a bad reply from the reply itself.** Owner taps the reply, says what's wrong in their own
   words (or "it should have used this source"); that becomes a fix proposal [B4][B7].
7. **Every test reply shows its source.** Cite the page or FAQ it used, or say clearly that it had
   none [B3][B4]. This is our honesty rule made visible.
8. **Saved test questions with a simple rating.** Good / OK / Wrong, re-run after each change; flag
   when an answer drifts from the owner's rating [B4].
9. **Starter tests generated for the owner**, including off-topic and "should refuse" cases [W2][W3].
   For us, always include the safety-pack and crisis cases.
10. **A "gaps" list** built from flags, fallbacks and failed tests, each closable once fixed [B4].
11. **Knowledge / Jobs / Actions explained in one line each** [A2]. Use our own plain words.
12. **Readiness checklist that advises, not blocks** (except safety, which does block) [A2][B5].
13. **"Still reading your website" state** in the test chat while sources index [A2][B3].
14. **Confirm-before-acting setting on actions** that change data or money [A2].
15. **Show what was flagged as missing** ("needs your sales data") and let the owner defer it [B7].

## What we don't adopt

1. **No raw prompt editors.** Not WATI's editable instruction text [W1], not AiSensy's free-text
   "Refine the voice" or Botpress's Instructions tabs as text boxes [A2][B2]. Owners change settings
   and answers, never prompt text.
2. **No generic personas.** No Friendly / Playful voice presets [A2] or role templates that change
   only tone [W1]. Tone follows the business and the safety pack.
3. **No promising a human who isn't there.** No pre-ticked "Human Handoff" [A2] unless the owner has
   named a real person and hours. If no one is there, the bot says so.
4. **No memory on by default.** Botpress makes it a toggle tab [B2][B7]; WATI sells "one continuous
   memory" [W7]; AiSensy lists "long-term user memory" [A3]. Ours stays off unless the owner turns it
   on and understands it.
5. **No crisis numbers from model memory.** Crisis lines come only from our vetted safety packs, never
   generated. None of the three show a crisis layer.
6. **No open web search by default.** Botpress turns it on for the whole web [B3]. Ours answers from
   owner-approved sources only.
7. **No hiding that it is a bot** ("customers won't know the difference") [W7].
8. **No locking the owner out while the builder edits** [B7]. Owner can always see and stop it.
9. **No score dashboards as the main test signal** (efficiency %, accuracy %) [W2]. Show real chats
   and plain verdicts instead.
10. **No one-agent-per-channel copies** [W1]. One assistant, many channels.
11. **No developer words in the main path**: cURL, intent groups, MCP, playbooks, webhooks [A2][B2].
    Keep them behind an "advanced" door.
12. **No English-only replies to Hindi/Hinglish users** [A3]. Reply in the user's language.
13. **No blocking safety warnings as advice.** Botpress readiness is advisory [B5]; our crisis floor is not.

---

## Sources

| Tag | Source |
|---|---|
| A1 | AiSensy News, "Introducing WhatsApp AI Agents 2.0", 23 Jul 2026 |
| A2 | AiSensy Help Center, "How to build a WhatsApp AI Agent in AiSensy", 4 Sep 2026 |
| A3 | Chatbotscape, "AiSensy Review (2026)" (third party) |
| W1 | WATI Help Center, "How to create an AI agent using Astra Vibe", updated 7 Dec 2026 |
| W2 | WATI Help Center, "How to use Astra's automated agent evaluation", 2 Sep 2026 |
| W3 | WATI Help Center, "Best practices for improving Astra AI Agent response quality", 2 Sep 2026 |
| W4 | WATI Help Center, "How to train your AI agent", 2 Jun 2026 |
| W5 | YouTube (WATI), "Meet Astra: AI-Powered Agents for Web & WhatsApp", transcript |
| W6 | YouTube (third party), "Astra by Wati Review - 2026", transcript |
| W7 | wati.io Astra product page |
| B1 | Botpress docs, "How Viber works" |
| B2 | Botpress docs, "Define agent behavior" |
| B3 | Botpress docs, "Add knowledge" |
| B4 | Botpress docs, "Test and improve" |
| B5 | Botpress docs, "Publish and share" |
| B6 | Botpress docs, Viber "Quickstart" |
| B7 | YouTube (third party, French), "Le nouveau Botpress Viber est impressionnant", transcript |
| B8 | Botpress Academy, "Studio: Emulator" |
| B9 | Botpress docs, Changelog |

W6 confirms the WATI flow (URL scan, then "after approving the changes") and shows the agent
saying info is "not available on the website" when it lacks an answer.

[A1]: https://news.aisensy.com/152186-introducing-whatsapp-ai-agents-2-0
[A2]: https://wiki.aisensy.com/en/articles/14838671-how-to-build-a-whatsapp-ai-agent-in-aisensy
[A3]: https://chatbotscape.com/reviews/aisensy-review
[W1]: https://support.wati.io/en/articles/13192821-how-to-create-an-ai-agent-using-astra-vibe
[W2]: https://support.wati.io/en/articles/14532662-how-to-use-astra-s-automated-agent-evaluation-to-deploy-reliable-ai-agents
[W3]: https://support.wati.io/en/articles/15604047-best-practices-for-improving-astra-ai-agent-response-quality
[W4]: https://support.wati.io/en/articles/11755911-how-to-train-your-ai-agent
[W5]: https://www.youtube.com/watch?v=HdTLh4loRB4
[W6]: https://www.youtube.com/watch?v=qM1MCYW5DJQ
[W7]: https://www.wati.io/products/astra/
[B1]: https://botpress.com/docs/viber/get-started/how-viber-works/
[B2]: https://botpress.com/docs/viber/build/behavior/
[B3]: https://botpress.com/docs/viber/build/knowledge/
[B4]: https://botpress.com/docs/viber/test-and-improve/
[B5]: https://botpress.com/docs/viber/deploy/publish-and-share/
[B6]: https://botpress.com/docs/viber/get-started/quickstart/
[B7]: https://www.youtube.com/watch?v=N7o3LOCzigI
[B8]: https://botpress.com/academy-lesson/studio-ui-emulator
[B9]: https://botpress.com/docs/changelog/
