# CLAUDE.md

## Project overview

**Virtual Interview Patient (VIP)** lets medical students practise patient interviews with an AI-simulated patient.
The problem it solves: there are only a few training patients (paid professional actors) but many students.
The app is for students **internationally**, so don't build anything specific to one country or school system into the core. Country- or school-specific criteria are configuration, not code.

- **Status:** Sprint 1 done (chat with AI-generated patients + diagnosis right/wrong + user interface). **Sprint 2** done: interview scoring (history checklist, communication rubric, overall score) and the diagnostic path (differential tables, automaton, path drawing).
- **Goal right now:** when a student picks the wrong diagnosis, show them which facts they missed or overlooked that would have led to the right one.
- **Way of working:** small sprints. Every sprint ends with something that runs and can be shown. **Cut scope early.** Simple and working beats complete.

## How it works

```
Case card (JSON)  +  Personality (.txt)  →  System prompt  →  Chat with AI patient  →  Student picks diagnosis  →  Feedback
```

1. **Case card**: one patient: demographics, symptoms, past illnesses, medication, a short life story (job, family, habits such as smoking), the true diagnosis and a differential table (see Scoring system). Hand-written at first, generated from Synthea later. The differential table is generated from the case's facts with an AI assistant when the case is created (not at runtime) and is not reviewed separately.
2. **Personality**: a plain `.txt` file describing how the patient talks and behaves, e.g. anxious, chatty, someone who downplays everything, or dry humour combined with downplaying. A form for creating these comes later.
3. **System prompt**: built from case card + personality + the fixed behaviour rules below.
4. **Chat**: the student interviews the patient and the replies stream in.
5. **Diagnosis**: the student clicks "I know what it is", picks a diagnosis from the case's options and gets feedback (see Scoring system).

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
- **Adding a case:** write the facts, then generate the differential table with an AI assistant following the rules above. Where no existing fact rules a wrong diagnosis out, add a pertinent negative to `facts`.

Other fields:
- **Case `id`** is a positive integer (`1`, `2`, …) and the file is `data/cases/<id>.json`. URLs use it (`/interview?case=3`), so they never reveal the diagnosis. For a new case, take the next free number and keep the `id` inside the file equal to the file name; the loader checks this.
- **`important: true`** on a fact marks the key facts scored in the history checklist (7–8 per case). If a case has none, all its facts are scored.
- **`rubric`** (optional): which file in `data/rubrics/` scores this case's communication. Defaults to `default`.
- **`badNews`** (optional): `true` for bad-news cases, so the scorer weighs SPIKES & NURSE more.

## Patient behaviour rules

These go into every system prompt. If you change these rules, run `pnpm eval` afterwards to check the patient still behaves correctly (from Sprint 3).

- **Feels like a person, not a form:** a flowing, natural conversation. The patient doesn't answer like a list or a questionnaire, and small talk, hesitation and side remarks are fine when they fit the personality.
- **Selective disclosure:** the patient opens with what is natural and makes sense for the personality. Further facts come out only when the student asks about them. For example, smoking comes up only when the student asks. Facts marked `hidden` are revealed only when asked very specifically. Answers are short, like a real person's, and fit the personality.
- **Speak like a patient:** no medical terms. Patients say "my chest feels tight", not "angina". The patient never names or hints at the diagnosis.
- **Consistency:** the patient only states facts from the case card. If asked about something not on the card, it gives a plausible "no" or "I don't know" and never invents new symptoms. It never contradicts what it said earlier.
- **Stay in character:** the patient never says it is an AI, never gives medical advice, never acts like somebody who already knows the diagnosis, and always sticks to their personality. The personality shows in *how* the patient talks and is never stated outright ("I tend to downplay things" is wrong; shrugging off the pain is right).
- **English:** the patient speaks and understands English and always answers in English.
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
- **AI:** Google Gemini (Flash) via the official `@google/genai` SDK, using `chats.create` + `sendMessageStream`. The Vercel AI SDK (`ai`, `@ai-sdk/react`) is used only for the chat UI (`useChat`) and its stream format. Scoring after the conversation uses the same SDK with `models.generateContent` and JSON response mode (`src/lib/scoring.ts`). AI calls run **only on the server** (API routes and server actions). The API key never reaches the browser.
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
    api/chat/route.ts     # server: builds prompt, streams patient reply (Gemini)
  components/             # chat UI (Interview, ChatMessages, ChatInput, DiagnosisPanel with scores, DiagnosticPathView = the path drawing)
  lib/
    case.ts               # case card type (the contract), loader
    prompt.ts             # builds system prompt from case + personality + rules
    llm.ts                # model choice (patient + scoring), token limits, Gemini client, chat and scoring configs, message conversion
    ui-stream.ts          # turns Gemini's text chunks into the stream format useChat reads
    i18n.ts               # loads the user-facing text from data/ui/
    scoring.ts            # diagnosis check, fact detection, history checklist, communication scoring, overall score (AI call + fallback)
    automaton.ts          # diagnostic path: candidates, path, classification (plain code)
data/
  cases/                  # case cards <id>.json (1.json, 2.json, …), incl. facts and differential table (9 wrong diagnoses)
  personalities/          # personality descriptions (*.txt)
  prompts/                # patient behaviour rules (patient-rules.txt), scoring prompt (history-scoring.txt)
  ui/                     # all user-facing text (en.json)
  rubrics/                # communication criteria: default.json (5 criteria) + school-specific scales later
evals/                    # test conversations + checks for patient behaviour
docs/                     # research notes (prompting, patient behaviour)
```

## Latency

A slow patient breaks the illusion, so keep replies feeling instant:
- Always **stream** replies, so the first words appear immediately.
- Use **one AI call per turn**. No chains of calls in the live chat. Checking, feedback and evaluation happen after the conversation or in evals.
- Use a fast model for the patient and keep the system prompt compact. The case card and rules are static, so Gemini's implicit caching can reuse them.

## API costs

API keys have a spending cap, so test cheaply and cache what you can:
- Keep the static part of the prompt (rules, case card, personality) identical across turns, so Gemini's implicit caching can reuse it.
- Use a small, cheap model for development and testing. Switch models through one setting in `src/lib/llm.ts`, never hard-coded in several places.
- Limit the length of the patient's replies (max output tokens). Real patients answer briefly anyway.
- Scoring costs one extra AI call per conversation (fact detection + communication in one call). The diagnostic path is plain code and free.
- Run evals on purpose, not on every save, and start with a small set of test conversations.

## Turn-taking

- The student can interrupt: sending a new message while the patient is still replying stops the current reply.
- The patient interrupting the student is **out of scope** for now. It only makes sense with voice.

## Sprint plan (parallel tracks)

Each track only depends on the case card format, so work in one track doesn't block another. Changes to the case card fields (facts, negatives, `differentials`) are agreed first, then the tracks can work in parallel.

| Track | Sprint 1 (done) | Sprint 2 (done) | Later |
|---|---|---|---|
| **Chat UI** | Chat window, streaming, stop button, nice design | Score panel (overall, history, communication criteria), diagnostic path drawn as a tree | |
| **Patient & prompt** | 7 hand-written case cards + 4 personalities + the rules | Pertinent negatives added to every case (`neg-` facts); 15 new cases (6–20, ages 6–88); all 20 cases set at the visit before the diagnosis | More personalities; research how real patients behave |
| **Diagnosis & feedback** | Pick from a list → right/wrong | Fact detection with turns, communication rubric scoring, overall score, differential tables (9 wrong diagnoses, AI-generated), automaton + feedback text | |
| **Breaking bad news** | — | — | 1 case with a serious diagnosis + SPIKES/NURSE feedback |
| **Data** | — | — | — |
| **Evals** | — | — | Scripted test conversations + automatic checks (reuse fact detection) |

| Track | Sprint 1 (prototype) | Next |
|---|---|---|
| **Chat UI** | Chat window, streaming, stop button, Nicer design | — |
| **Patient & prompt** | cases generated by Synthea and adapted to this website | More personalities and cases |
| **Diagnosis & feedback** | Pick from a list → right/wrong, History checklist, then AI communication feedback | — |
| **Breaking bad news** | — | — |
| **Data** | — | — |
| **Evals** | — | — |

## Evaluation (showing that the patient behaves correctly)

`evals/` contains scripted student questions per case. Each reply is checked automatically by code and by an AI judge:
- **Disclosure:** did the patient reveal facts it wasn't asked about? (uses fact detection)
- **Language:** did it use medical terms or name the diagnosis?
- **Consistency:** did it invent facts that aren't on the case card, or contradict itself?
- **Reaction:** does the patient react in line with its personality, and respond to empathy or bluntness?

Run the evals after every prompt change and keep the results so improvements can be shown.

## Out of scope for now (cut early!)

Fine-tuning (prompting first, and only consider fine-tuning with real eval data), voice, the patient interrupting, user accounts, a database, a personality form, and a general diagnosis engine (the per-case differential table replaces it).

**Languages:** the app and the patient are English-only for now. Keep all user-facing text and prompts in files, not hard-coded, so other languages can be added later.

## Conventions

- Choose the simplest solution that works. Ask before adding a dependency.
- Small components and functions with clear names. Comments explain *why*.
- Prompt text lives in files (`data/`, `src/lib/prompt.ts`), not scattered through components.
- Scoring logic is plain code, checked by running it by hand (no unit tests). AI is only used where language understanding is needed (fact detection, communication scoring).

## Environment & secrets

- `.env.local` contains `GEMINI_API_KEY=...`. Optional: `GEMINI_MODEL=...` (patient model, default `gemini-3.5-flash-lite`), `SCORING_MODEL=...` (scoring model, defaults to the patient model). Never commit it. It must be in `.gitignore`.
- On Vercel, set the key in the project's environment variables.
- **Synthetic data only.** Never use real patient data.

## Workflow (GitLab)

- One milestone per sprint. Tasks are issues on the board (To Do / Doing / Done), labelled by track.
- Short branches (`feature/chat-stream`) are merged into `main` via merge request.
- Before merging, `pnpm build` passes and you can hold a conversation with the patient and get feedback.

## References

- Synthea: https://github.com/synthetichealth/synthea (conditions use SNOMED CT codes; modules describe disease progression, not differentials)
- Google GenAI SDK (JS): https://github.com/googleapis/js-genai
- Vercel AI SDK (chat UI): https://ai-sdk.dev
- shadcn/ui: https://ui.shadcn.com
- ICD-11 (WHO) for diagnosis names and codes. Countries use national versions, e.g. ICD-10-CM (US) or ICD-10-GM (Germany).
- Calgary–Cambridge Guide: Kurtz, Silverman & Draper, *Skills for Communicating with Patients*
- Kalamazoo Consensus Statement: Makoul et al., "Essential elements of communication in medical encounters", *Academic Medicine*, 2001
- Berlin Global Rating: Scheffer et al., "Assessing students' communication skills: validation of a global rating", *Adv Health Sci Educ*, 2008
- SPIKES protocol: Baile et al., "SPIKES — A Six-Step Protocol for Delivering Bad News", *The Oncologist*, 2000
- NURSE: VitalTalk (https://www.vitaltalk.org)
- PriMock57 (mock consultation transcripts, for realistic patient language): https://github.com/babylonhealth/primock57
