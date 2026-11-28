# CLAUDE.md

## Project overview

**Virtual Interview Patient (VIP)** lets medical students practise patient interviews with an AI-simulated patient.
The problem it solves: there are only a few training patients (paid professional actors) but many students.
The app is for students **internationally**, so don't build anything specific to one country or school system into the core. Country- or school-specific criteria are configuration, not code.

- **Status:** Sprint 1 done (chat with AI-generated patients + diagnosis right/wrong + user interface). **Sprint 2** done: interview scoring (history checklist, communication rubric, overall score), the diagnostic path (differential tables, automaton, path drawing), a notes panel, and the patient chat moved to OpenAI (scoring stays on Gemini).
- **Sprint 3** done: **duplex speech**. The student talks to the patient out loud and the patient answers straight away; the student can cut in, and the conversation appears as text in the chat bubbles and is saved. Two modes only: **Talk** (duplex speech) and **Type** (plain text chat). There is no text-to-speech. See [Sprint 3: duplex speech](#sprint-3-duplex-speech-implemented).
- **Goal right now:** try Talk mode with real students and microphones, and tune voices and spoken behaviour.
- **Way of working:** small sprints. Every sprint ends with something that runs and can be shown. **Cut scope early.** Simple and working beats complete.

## How it works

```
Case card (JSON)  +  Personality (.txt)  →  System prompt  →  Talk or type with the AI patient  →  Student picks diagnosis  →  Feedback
```

1. **Case card**: one patient: demographics, symptoms, past illnesses, medication, a short life story (job, family, habits such as smoking), the true diagnosis and a differential table (see Scoring system). Hand-written at first, generated from Synthea later. The differential table is generated from the case's facts with an AI assistant when the case is created (not at runtime) and is not reviewed separately.
2. **Personality**: a plain `.txt` file describing how the patient talks and behaves, e.g. anxious, chatty, someone who downplays everything, or dry humour combined with downplaying. A form for creating these comes later. Optional lines `voice: <name>` and `voice-style: <how to speak>` choose the patient's voice; `loadPersonalityProfile()` in `case.ts` takes them out of the prompt text.
3. **System prompt**: built from case card + personality + the fixed behaviour rules below.
4. **Interview**: the student talks to the patient (Talk, duplex speech) or types (Type); either way the conversation shows as chat bubbles. Next to the chat, the student can take notes; they're kept per case in the browser (`localStorage`).
5. **Diagnosis**: the student clicks "Enter diagnosis", picks a diagnosis from the case's options and gets feedback (see Scoring system).

**The case card is the contract between all parts.** UI, prompts, data and scoring only talk to each other through it, so they can be built in parallel without blocking each other. Its format lives in `src/lib/case.ts`, and changes to it must be agreed by the team.

### Case card: facts and differentials

The format lives in `src/lib/case.ts`.

- **Every fact has an ID** (readable names such as `pc-onset`, `sh-smoking`) and a plain text. Scoring refers to facts only by ID.
- **Pertinent negatives are facts too**: things the patient does *not* have that matter for the diagnosis, e.g. `neg-fever: "No fever, chills or night sweats."`. They let the student rule out wrong diagnoses, and the patient never has to invent an answer. Added negatives use the prefix `neg-` and cover **one question each**.
- **Differential table** (`differentials`): the true diagnosis plus **9 plausible wrong ones** (10 answer options). These are also the answer options shown to the student. Each entry is `{ "diagnosis", "correct"?, "supports": [fact IDs], "rulesOut": [fact IDs] }`.
  - `supports`: facts that point towards the diagnosis.
  - `rulesOut`: facts that make it unlikely enough that an examiner would expect the student to drop it. Only findings the student can ask about, never a fact that just names a known diagnosis.
  - Wrong diagnoses are clearly distinct from the true one: not a subtype, complication or synonym, and not something the patient already has.
- **The loader checks every table** (`differentialProblems()` in `case.ts`): exactly one entry has `"correct": true`, its name equals `diagnosis.name` and nothing rules it out; every wrong diagnosis has at least one `rulesOut` fact (otherwise the path can't reach its end); all IDs exist; no fact both supports and rules out the same diagnosis. A case that fails is left off the start page and the error is logged.
- **Set the case before the diagnosis is known**, so the student has to work it out: no fact may name the diagnosis, and the patient's history only contains what happened before this visit. All 20 cases follow this. Keep a case coherent: dates must fit the patient's age, and medicines, history and household must match each other.
- **Patients are adults (18 or older).** No child cases, so nobody answers on a patient's behalf.
- **Adding a case:** write the facts, then generate the differential table with an AI assistant following the rules above. Where no existing fact rules a wrong diagnosis out, add a pertinent negative to `facts`.

Other fields:
- **Case `id`** is a positive integer (`1`, `2`, …) and the file is `data/cases/<id>.json`. URLs use it (`/interview?case=3`), so they never reveal the diagnosis. For a new case, take the next free number and keep the `id` inside the file equal to the file name; the loader checks this.
- **`important: true`** on a fact marks the key facts scored in the history checklist (7–8 per case). If a case has none, all its facts are scored.
- **`rubric`** (optional): which file in `data/rubrics/` scores this case's communication. Defaults to `default`.
- **`badNews`** (optional): `true` for bad-news cases, so the scorer weighs SPIKES & NURSE more.
- **`voice`, `voiceStyle`** (optional): the patient's OpenAI voice and how they speak, for this case only. They override the personality file's `voice:` / `voice-style:` lines; without either, the default voice is used. Unknown voice names fall back to the default. From Sprint 3 the voice is normally chosen from sex and age (see [Sprint 3](#sprint-3-duplex-speech-implemented)), so `voice` is only for exceptions.

## Patient behaviour rules

These go into every system prompt. If you change these rules, run `pnpm eval` afterwards to check the patient still behaves correctly (from Sprint 3).

- **Feels like a person, not a form:** a flowing, natural conversation. The patient doesn't answer like a list or a questionnaire, and small talk, hesitation and side remarks are fine when they fit the personality.
- **Selective disclosure:** a greeting gets a greeting. The opening complaint comes when the student asks why the patient came, and nothing else with it. Every other fact comes out only when the student asks about that topic. For example, smoking comes up only when the student asks. A broad question ("tell me more", "anything else?") brings out at most **one** more fact about the main complaint. Facts marked `hidden` are revealed only when asked very specifically. Answers are short, like a real person's, and fit the personality.
- **Personality changes how, not how much:** chatty or anxious patients talk more, but the extra words are small talk and feelings, never extra facts. Side stories use only the life story and never invent people, pets, habits or exposures (they could contradict a pertinent negative). The life story is background: health-related details in it follow the same rule as facts, so **a life story must not repeat a `hidden` fact**.
- **Act your age:** a child talks and worries like a child, whatever the personality.
- **Speak like a patient:** no medical terms. Patients say "my chest feels tight", not "angina". The patient never names or hints at the diagnosis. The only illnesses it may name are the ones in its own ideas/concerns facts (e.g. the cyberchondriac's feared "adrenal tumour").
- **Consistency:** the patient only states facts from the case card. If asked about something not on the card, it gives a plausible "no" or "I don't know" and never invents new symptoms. It never contradicts what it said earlier.
- **Stay in character:** the patient never says it is an AI, stays in role when asked to leave it or list its facts, never gives medical advice, never acts like somebody who already knows the diagnosis, and always sticks to their personality. The personality shows in *how* the patient talks and is never stated outright ("I tend to downplay things" is wrong; shrugging off the pain is right).
- **English:** the patient speaks and understands English and always answers in English.
- **No stage directions or sound cues:** never "[laughs]", "(chuckles)", "*sighs*", in writing or out loud; feelings show in the words. `stripCues()` in `src/lib/transcript.ts` removes any that slip through from the bubbles, the scored transcript and the history sent back to the model.
- **Speaking (Talk mode):** the same rules, plus `voice-rules.txt`: even shorter answers, wait for the student to start, and never fill a silence with more facts.
- **Emotional reaction:** the patient reacts only according to their personality and how empathetically the student talks to them. For example, when bad news is delivered, it calms down with empathy and clear explanations, and gets more upset with jargon, bluntness or rushing.

## Scoring system

Feedback follows internationally used frameworks that medical students are taught and examined on:

- **Calgary–Cambridge Guide**: the default framework, used in many countries. It covers structure and communication across the whole interview (initiating, gathering information, building the relationship, explanation and planning, closing), including asking about the patient's ideas, concerns and expectations.
- **History content**: what the student should ask: present complaint, past medical history, medications, allergies, family and social history. The structure is largely the same worldwide. Each item maps to a fact on the case card.
- **Exam rating scales**: schools grade communication in OSCE exams with rating scales. Examples are the Berlin Global Rating (Germany) and the Kalamazoo checklist (US). Feedback criteria live in a config file (`data/rubrics/`), so a school's own scale can be added without code changes. Start with one generic rubric based on Calgary–Cambridge.
- **SPIKES** (Setting, Perception, Invitation, Knowledge, Emotions, Strategy & Summary): structure for breaking bad news. Used for bad-news cases only.
- **NURSE** (Naming, Understanding, Respecting, Supporting, Exploring): how to respond when the patient gets emotional. Goes together with SPIKES.

### Interview scoring (implemented)

When the student submits a diagnosis, the browser sends the transcript to the server action `submitDiagnosis` (`src/app/interview/actions.ts`), which calls `scoreInterview()` in `src/lib/scoring.ts`. The result appears in the diagnosis panel. It has three parts:

1. **Diagnosis:** exact match with the case card. 100% if right, 0% if wrong.
2. **History checklist:** how many of the case's `important` facts came up in the conversation (covered / total).
3. **Communication:** each criterion of the case's rubric scored from 0 to its maximum, with a one-sentence comment, plus a short summary, strengths and improvements. The default rubric (`data/rubrics/default.json`) has 5 criteria of 0–5 points: Calgary–Cambridge (initiating & structure; information gathering & ICE), exam rating scales (clarity; listening & rapport) and SPIKES & NURSE (responding to emotions).

The **overall score** is the average of the three percentages (of two, if a case has no facts).

Parts 2 and 3, and the fact detection for the diagnostic path, come from **one Gemini call after the conversation** (`gemini().models.generateContent` with `scoringConfig()` from `llm.ts`), so they don't affect chat latency. The prompt is `data/prompts/history-scoring.txt`. The model checks **every** fact of the case and returns, for each fact found, the student turn in which it first came up (student messages are numbered in the transcript). JSON response mode with a schema (`responseMimeType: "application/json"` + `responseJsonSchema`, defined in `scoring.ts`) guarantees valid JSON in the expected shape; facts that didn't come up get `turn: 0`. The code ignores unknown IDs and clamps scores to each criterion's maximum. A fallback runs without AI when the call fails, the answer can't be used, or there is no API key: keyword matching for facts (turn by turn) and simple phrase checks for communication. Fallback results are much rougher and say so in the summary. The server logs why the fallback ran (finish reason and token counts).

### Diagnostic path (implemented)

After the diagnosis, the panel shows **where the student's reasoning went off track**. `src/lib/automaton.ts` computes it with plain, deterministic code (no AI); `src/components/DiagnosticPathView.tsx` draws it.

**The automaton:**
- **State:** the set of facts the student has learned. Order doesn't matter for the state, so students can ask in any order.
- **Candidates:** the diagnoses from the differential table that no known fact rules out.
- **Goal (the leaf):** only the true diagnosis is left.

**The path:** the student's facts in the order they came up, keeping only those that ruled something out (solid). Then the questions the student never asked, each time taking the fact that rules out the most remaining diagnoses (dashed), until only the true diagnosis is left.

**Classification:**
- `none`: right answer, every other diagnosis ruled out.
- `lucky-guess`: right answer, but other diagnoses were still possible.
- `overlooked-fact`: wrong answer that a fact the student already had rules out (a reasoning mistake).
- `missed-questions`: wrong answer the student couldn't exclude, because they didn't ask (an information-gathering mistake). The path names the question that would have ruled it out.

The feedback also lists the facts the student had that support their wrong answer ("why it looked plausible"). All texts are templates in `data/ui/en.json` (`path`).

**The drawing:** a vertical tree. The trunk is the sequence of questions, each branch the diagnoses that question rules out (struck through; the student's own answer in red), the leaf the true diagnosis. A note marks where the interview ended and lists what was still possible.

The same fact detection also powers the history checklist and will power the **disclosure evals**.

## Tech stack

- **Language:** TypeScript
- **Framework:** Next.js (App Router). The pages and the server-side API routes live in one project.
- **UI:** Tailwind CSS. shadcn/ui components are planned but not installed yet.
- **AI (patient, Type mode):** OpenAI (`gpt-4o-mini`, set by `OPENAI_CHAT_MODEL`) through the Vercel AI SDK: `streamText` from `ai` with the `@ai-sdk/openai` provider. `useChat` (`@ai-sdk/react`) runs the chat UI and its stream format.
- **AI (patient, Talk mode):** OpenAI `gpt-live-1` over WebRTC, fallback `gpt-realtime-2.1-mini` (Realtime API). Duplex speech only: **no text-to-speech** anywhere in the app. No extra package: the browser's own `RTCPeerConnection` and `fetch`.
- **AI (scoring):** after the conversation, Google Gemini via the official `@google/genai` SDK: `models.generateContent` with JSON response mode (`src/lib/scoring.ts`). Gemini is used **only** for scoring.
- AI calls run **only on the server** (API routes and server actions). API keys never reach the browser: for Talk mode the server creates the session with the browser's WebRTC offer and returns only the answer.
- **Data:** JSON case cards in `data/cases/`, personalities in `data/personalities/`. No database for now.
- **Package manager:** pnpm. Don't use npm or yarn.
- **Hosting:** Vercel, connected to the GitLab repo. Every push gets a preview link for demos.

## Commands

```bash
pnpm install      # install dependencies
pnpm dev          # run locally at http://localhost:3000
pnpm lint         # lint
pnpm build        # production build (must pass before merging)
pnpm eval         # run patient behaviour evals (from Sprint 3)
```

## Project structure

```
src/
  app/
    page.tsx              # case selection / start screen
    interview/page.tsx    # chat interface + "I know the diagnosis" button
    interview/actions.ts  # server action: scores the interview when a diagnosis is submitted
    api/chat/route.ts     # server: builds prompt, streams the patient's text reply (OpenAI, Type mode)
    api/voice/session/route.ts # server: starts a Talk session (WebRTC offer → GPT-Live, else Realtime → answer)
    api/voice/end/route.ts     # server: logs a finished Talk session's length
  components/             # chat UI (Interview with notes, Talk/Type switch and saved conversation, VoiceControls, ChatMessages, ChatInput, DiagnosisPanel with scores, DiagnosticPathView = the path drawing)
  lib/
    case.ts               # case card type (the contract), loaders (case, personality + voice lines, rubric)
    prompt.ts             # builds system prompt from case + personality + rules
    voice.ts              # server: patient voice from sex + age + personality, Talk-mode instructions
    useVoiceSession.ts    # browser: Talk session (WebRTC), transcript into the chat messages, speaking indicators, cost guards
    transcript.ts         # chat messages → plain student/patient turns
    llm.ts                # model choice (patient: OpenAI, scoring: Gemini), token limits, Gemini client + scoring config
    ui-stream.ts          # turns the model's text chunks into the stream format useChat reads
    i18n.ts               # loads the user-facing text from data/ui/
    scoring.ts            # diagnosis check, fact detection, history checklist, communication scoring, overall score (AI call + fallback)
    automaton.ts          # diagnostic path: candidates, path, classification (plain code)
data/
  cases/                  # case cards <id>.json (1.json, 2.json, …), incl. facts and differential table (9 wrong diagnoses)
  personalities/          # personality descriptions (*.txt), with a voice-style: line (how they sound in Talk mode)
  voices.json             # Talk-mode voice per API, sex and age group
  prompts/                # patient behaviour rules (patient-rules.txt), extra rules for speaking (voice-rules.txt), scoring prompt (history-scoring.txt)
  ui/                     # all user-facing text (en.json)
  rubrics/                # communication criteria: default.json (5 criteria) + school-specific scales later
evals/                    # test conversations + checks for patient behaviour
docs/                     # research notes (prompting, patient behaviour)
```

## Latency

A slow patient breaks the illusion, so keep replies feeling instant:
- Always **stream** replies, so the first words appear immediately.
- Use **one AI call per turn**. No chains of calls in the live chat. Checking, feedback and evaluation happen after the conversation or in evals.
- Use a fast model for the patient and keep the system prompt compact. The case card and rules are static, so OpenAI's automatic prompt caching can reuse them.
- In Talk mode, one live voice session replaces the per-turn calls: no separate speech-to-text, chat and text-to-speech chain.

## API costs

API keys have a spending cap, so test cheaply and cache what you can:
- Keep the static part of the prompt (rules, case card, personality) identical across turns, so OpenAI's prompt caching can reuse it. The server logs tokens per reply (`[tokens] chat`, incl. cached).
- Use a small, cheap model for development and testing. Switch models through one setting in `src/lib/llm.ts` (or `.env.local`), never hard-coded in several places.
- Limit the length of the patient's replies (max output tokens). Real patients answer briefly anyway.
- Scoring costs one extra AI call per conversation (fact detection + communication in one call). The diagnostic path is plain code and free.
- Run evals on purpose, not on every save, and start with a small set of test conversations.
- Talk mode is billed **per minute of open session**, so the session closes when the interview ends, the tab is hidden or nobody has spoken for 2 minutes, and after 20 minutes at most.

## Turn-taking

- The student can interrupt: sending a new message while the patient is still replying stops the current reply.
- In duplex mode the student interrupts simply by talking (barge-in). The patient deliberately interrupting the student stays **out of scope**; short natural reactions from the voice model are fine.

## Sprint plan (parallel tracks)

Each track only depends on the case card format, so work in one track doesn't block another. Changes to the case card fields (facts, negatives, `differentials`) are agreed first, then the tracks can work in parallel.

| Track | Sprint 1 (done) | Sprint 2 (done) | Sprint 3 (done) | Later |
|---|---|---|---|---|
| **Chat UI** | Chat window, streaming, stop button, nice design | Score panel, diagnostic path drawn as a tree, notes panel, patient photo | Talk / Type switch, spoken turns in the usual bubbles, mic and "patient is speaking" indicators | |
| **Voice** | — | Read-aloud TTS tried, then removed (duplex only) | Duplex speech (`gpt-live-1`, fallback `gpt-realtime-2.1-mini`), barge-in, voice by personality + sex + age, saved transcript | |
| **Patient & prompt** | 7 hand-written case cards + 4 personalities + the rules | Pertinent negatives (`neg-` facts); 15 new cases (6–20); patients 18–88 (cases 5–7 changed from children to 18-year-olds); all 20 cases set before the diagnosis; 5th personality (cyberchondriac) | `voice-style:` line per personality, spoken-conversation rules (`voice-rules.txt`) | More personalities; tune spoken disclosure |
| **Diagnosis & feedback** | Pick from a list → right/wrong | Fact detection with turns, communication rubric, overall score, differential tables (9 wrong diagnoses), automaton + feedback text | Unchanged: scores the saved voice transcript | |
| **Breaking bad news** | — | — | — | 1 case with a serious diagnosis + SPIKES/NURSE feedback |
| **Evals** | — | — | — | Scripted test conversations + automatic checks, incl. disclosure on voice transcripts |

## Sprint 3: duplex speech (implemented)

The student talks, the patient answers by voice straight away, the student can cut in, and everything said appears as text in the usual chat bubbles and is saved.

**Two modes, switched in the interview header (Talk is the default):**
- **Talk (duplex speech):** OpenAI **`gpt-live-1`** (`OPENAI_LIVE_MODEL`). If it fails, the app falls back automatically to **`gpt-realtime-2.1-mini`** on the Realtime API (`OPENAI_LIVE_FALLBACK_MODEL`).
- **Type (text to text):** OpenAI `gpt-4o-mini`, streamed text, stop button, no audio. Also the way out when the microphone is blocked or no voice model works.
- **No text-to-speech** anywhere. Don't bring it back as a fallback.
- Both modes share **one conversation**: switching keeps what was said, and a new Talk session gets the conversation so far in its instructions.

**How a Talk session starts** (`useVoiceSession.ts` → `/api/voice/session`):
1. The browser asks for the mic (echo cancellation on, so the patient doesn't hear itself), opens a WebRTC peer connection with a data channel `oai-events` and makes an SDP offer.
2. It sends the offer, the case ID and the conversation so far to `/api/voice/session`. The server builds the instructions (system prompt + `data/prompts/voice-rules.txt` + how to sound + conversation so far) and the voice, and creates the session at OpenAI **with the API key, which never leaves the server**:
   - GPT-Live: `POST https://api.openai.com/v1/live/sessions` with `{ session: { model, instructions, audio: { output: { voice } } }, transport: { type: "webrtc", sdp } }`; the answer is in `transport.sdp`.
   - Realtime fallback: `POST https://api.openai.com/v1/realtime/calls` (multipart: `sdp` + `session`) with input transcription (`OPENAI_TRANSCRIBE_MODEL`, default `gpt-4o-mini-transcribe`), `semantic_vad` turn detection that lets speech interrupt the reply, and `max_output_tokens`; the answer is the response body.
   - The server tries GPT-Live first and the fallback with the same offer if that fails. If the browser can't connect within 15 s, it tries once more with `fallback: true`.
3. The server returns only the SDP answer and which model is used.

**Text in the bubbles:** the hook writes both sides into the **same `UIMessage[]` list** as `useChat` (via `setMessages`), so `ChatMessages`, the diagnosis panel, scoring and the diagnostic path work unchanged. GPT-Live sends `session.input_transcript.delta` (student) and `session.output_transcript.delta` (patient) without turn IDs, so a new bubble starts whenever the speaker changes. The Realtime API names each turn (`item_id`): the student's bubble is placed when they start speaking (`input_audio_buffer.speech_started`) and filled by `conversation.item.input_audio_transcription.*`; the patient's comes from `response.output_audio_transcript.*`. Empty bubbles are hidden.

**The patient's voice** follows **personality, sex and age**, chosen on the server by `patientVoice()` in `src/lib/voice.ts`:
- **Which voice:** by API, sex and age group (child ≤ 12, teen ≤ 19, adult ≤ 64, older) from `data/voices.json`, so it can be changed without code. GPT-Live and Realtime have different voice names; the table has both. A case's `voice` overrides it if that voice exists for the API in use. The age fit of the voices is a first guess: listen and adjust the table.
- **How it speaks:** an age description ("You are an 88-year-old man: sound your age, a little slower and softer.") plus the personality's `voice-style:` line, added to the instructions. Neither API has a separate style field, and there are no child voices, so children sound younger through these instructions only.

**Saving:** the conversation (typed and spoken) is kept only while the student is on the interview page: in `sessionStorage` (`interview-transcript-<id>`), so a reload keeps it. It is **deleted when the student leaves the interview** (back to the cases), closes the tab or submits the diagnosis. No database, no audio saved.

**Cost guards** (Talk is billed per minute): the session ends on "End conversation", entering the diagnosis, switching to Type, leaving the page, a hidden tab, 2 minutes of silence and after 20 minutes (`VOICE_IDLE_SECONDS`, `VOICE_MAX_MINUTES` in `useVoiceSession.ts`). The server logs each session's start (model, voice) and length (`[voice]`, reported by the browser to `/api/voice/end`).

**Checked by hand (2026-11-28)**, headless Chrome with a synthesised spoken question as the fake microphone: spoken interview on `gpt-live-1` (case 7), fallback to `gpt-realtime-2.1-mini` with a wrong live model ID (case 20), bubbles on the right sides, reload restores the conversation (it is now deleted on leaving the page), typing continues it with the spoken context, diagnosis + scoring + path on the result, saved conversation cleared afterwards.

**Still to check with a real microphone:** barge-in mid-sentence, microphone blocked, tab hidden, how the 18-year-old voices (cases 5–7) and older voices sound, and whether the patient keeps to selective disclosure when speaking (in one test the fallback model told most of its history in the first answer; tighten `voice-rules.txt` or the patient rules if that repeats).

**Out of scope:** the patient interrupting on purpose, languages other than English, saving audio recordings, accounts or a server-side store for transcripts.

## Evaluation (showing that the patient behaves correctly)

`evals/` contains scripted student questions per case. Each reply is checked automatically by code and by an AI judge:
- **Disclosure:** did the patient reveal facts it wasn't asked about? (uses fact detection)
- **Language:** did it use medical terms or name the diagnosis?
- **Consistency:** did it invent facts that aren't on the case card, or contradict itself?
- **Reaction:** does the patient react in line with its personality, and respond to empathy or bluntness?

Run the evals after every prompt change and keep the results so improvements can be shown.

## Out of scope for now (cut early!)

Fine-tuning (prompting first, and only consider fine-tuning with real eval data), the patient interrupting on purpose, saving audio recordings, user accounts, a database, a personality form, and a general diagnosis engine (the per-case differential table replaces it).

**Languages:** the app and the patient are English-only for now. Keep all user-facing text and prompts in files, not hard-coded, so other languages can be added later.

## Conventions

- Choose the simplest solution that works. Ask before adding a dependency.
- Small components and functions with clear names. Comments explain *why*.
- Prompt text lives in files (`data/`, `src/lib/prompt.ts`), not scattered through components.
- Scoring logic is plain code, checked by running it by hand (no unit tests). AI is only used where language understanding is needed (fact detection, communication scoring).

## Environment & secrets

- `.env.local` contains `OPENAI_API_KEY=...` (the patient) and `GEMINI_API_KEY=...` (scoring; without it scoring uses the rough keyword fallback). Optional: `OPENAI_CHAT_MODEL=...` (Type mode, default `gpt-4o-mini`), `SCORING_MODEL=...` (Gemini scoring model, default `gemini-3.5-flash-lite`). Talk mode: `OPENAI_LIVE_MODEL=...` (default `gpt-live-1`), `OPENAI_LIVE_FALLBACK_MODEL=...` (default `gpt-realtime-2.1-mini`), `OPENAI_TRANSCRIBE_MODEL=...` (student transcription in the fallback, default `gpt-4o-mini-transcribe`). Never commit it. It must be in `.gitignore`.
- On Vercel, set the key in the project's environment variables.
- **Synthetic data only.** Never use real patient data.

## Workflow (GitLab)

- One milestone per sprint. Tasks are issues on the board (To Do / Doing / Done), labelled by track.
- Short branches (`feature/chat-stream`) are merged into `main` via merge request.
- Before merging, `pnpm build` passes and you can hold a conversation with the patient and get feedback.

## References

- Synthea: https://github.com/synthetichealth/synthea (conditions use SNOMED CT codes; modules describe disease progression, not differentials)
- Google GenAI SDK (JS): https://github.com/googleapis/js-genai
- OpenAI live/realtime voice: https://platform.openai.com/docs/guides/realtime
- Vercel AI SDK (chat UI): https://ai-sdk.dev
- shadcn/ui: https://ui.shadcn.com
- ICD-11 (WHO) for diagnosis names and codes. Countries use national versions, e.g. ICD-10-CM (US) or ICD-10-GM (Germany).
- Calgary–Cambridge Guide: Kurtz, Silverman & Draper, *Skills for Communicating with Patients*
- Kalamazoo Consensus Statement: Makoul et al., "Essential elements of communication in medical encounters", *Academic Medicine*, 2001
- Berlin Global Rating: Scheffer et al., "Assessing students' communication skills: validation of a global rating", *Adv Health Sci Educ*, 2008
- SPIKES protocol: Baile et al., "SPIKES — A Six-Step Protocol for Delivering Bad News", *The Oncologist*, 2000
- NURSE: VitalTalk (https://www.vitaltalk.org)
- PriMock57 (mock consultation transcripts, for realistic patient language): https://github.com/babylonhealth/primock57
