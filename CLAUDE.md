# CLAUDE.md

## Project overview

**Virtual Interview Patient (VIP)** lets medical students practise patient interviews with an AI-simulated patient.
The problem it solves: there are only a few training patients (paid professional actors) but many students.
The app is for students **internationally**, so don't build anything specific to one country or school system into the core. Country- or school-specific criteria are configuration, not code.

- **Status:** Sprint 1 done (chat with AI-generated patients + diagnosis right/wrong + user interface). **Sprint 2** in progress: interview scoring is done (history checklist, communication rubric, overall score); the differential comparison is next.
- **Goal right now:** when a student picks the wrong diagnosis, show them which facts they missed or overlooked that would have led to the right one.
- **Way of working:** small sprints. Every sprint ends with something that runs and can be shown. **Cut scope early.** Simple and working beats complete.

## How it works

```
Case card (JSON)  +  Personality (.txt)  →  System prompt  →  Chat with AI patient  →  Student picks diagnosis  →  Feedback
```

1. **Case card**: one patient: demographics, symptoms, past illnesses, medication, a short life story (job, family, habits such as smoking), the true diagnosis and a differential table (see Scoring system). Hand-written at first, generated from Synthea later. The differential table is always written by hand and reviewed.
2. **Personality**: a plain `.txt` file describing how the patient talks and behaves, e.g. anxious, chatty, someone who downplays everything, or dry humour combined with downplaying. A form for creating these comes later.
3. **System prompt**: built from case card + personality + the fixed behaviour rules below.
4. **Chat**: the student interviews the patient and the replies stream in.
5. **Diagnosis**: the student clicks "I know what it is", picks a diagnosis from the case's options and gets feedback (see Scoring system).

**The case card is the contract between all parts.** UI, prompts, data and scoring only talk to each other through it, so they can be built in parallel without blocking each other. Its format lives in `src/lib/case.ts`, and changes to it must be agreed by the team.

### Case card: facts and differentials

- **Every fact has an ID** (`f1`, `f2`, …) and a patient-language text, e.g. `f3: "It gets worse when I climb the stairs"`. Scoring and evals refer to facts only by ID.
- **Pertinent negatives are facts too**: things the patient does *not* have that matter for the diagnosis, e.g. `f9: "No, I haven't had a fever"`. They let the student rule out wrong diagnoses, and the patient never has to invent an answer.
- **Differential table** (`differentials`): the true diagnosis plus 3–4 plausible wrong ones. These are also the answer options shown to the student. For each diagnosis, the table lists which fact IDs **support** it and which **rule it out**.
- **`reviewed`**: `true` only after a medical student or doctor on the team has checked the facts and the differential table. Only reviewed cases are shown to students.

Fields already in use (see `src/lib/case.ts`):
- **Case `id`** is a positive integer (`1`, `2`, …) and the file is `data/cases/<id>.json`. URLs use it (`/interview?case=3`), so they never reveal the diagnosis. For a new case, take the next free number and keep the `id` inside the file equal to the file name; the loader checks this.
- **`important: true`** on a fact marks the key facts scored in the history checklist (7–8 per case). If a case has none, all its facts are scored.
- **`rubric`** (optional): which file in `data/rubrics/` scores this case's communication. Defaults to `default`.
- **`badNews`** (optional): `true` for bad-news cases, so the scorer weighs SPIKES & NURSE more.
- Fact IDs are currently readable names (`pc-onset`, `sh-smoking`), not `f1`, `f2`.
- `differentials` is currently a plain list of 6 wrong diagnoses (the answer options), without support / rule-out fact IDs. `reviewed` doesn't exist yet.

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

Parts 2 and 3 come from **one Gemini call after the conversation** (`gemini().models.generateContent` with `scoringConfig()` from `llm.ts`), so they don't affect chat latency. The prompt is `data/prompts/history-scoring.txt`. JSON response mode (`responseMimeType: "application/json"`) makes the model answer in JSON. The code ignores unknown IDs and clamps scores to each criterion's maximum. A fallback runs without AI when the call fails, the JSON is invalid, there is no API key, or `MOCK_AI=true` is set: keyword matching for facts and simple phrase checks for communication. Fallback results are much rougher and say so in the summary.

### Diagnostic path feedback (Sprint 2, next)

When the student picks a diagnosis, show not just right or wrong, but **where their reasoning went off track**:

1. **Fact detection (done, part of the scoring call above):** the AI returns `found: true/false` per fact ID. It currently checks only `important` facts; the comparison needs every fact listed in the differential table.
2. **Comparison (plain code, no AI):** `scoring.ts` compares the chosen diagnosis with the true one using the differential table:
   - **Discriminating facts** are the facts that support the true diagnosis or rule out the chosen one.
   - Each discriminating fact is classified as:
     - **Never asked**: it didn't come up. This is an information-gathering mistake.
     - **Asked, but overlooked**: it came up, but the student still chose wrong. This is a reasoning mistake.
   - The comparison is deterministic: the same input always gives the same result, and it is covered by unit tests.
3. **Feedback text:** short, specific sentences built from the comparison, e.g. *"You chose pneumonia. You never asked about weight loss, and the patient would have told you they lost 6 kg without trying, which points to lung cancer."* For a correct diagnosis, mention any discriminating facts the student didn't ask about ("right, but you could have been more sure by asking about…").

The same fact detection already powers the **history checklist** and will power the **disclosure evals**: it's built once and used three times.

This is an order-independent "automaton": students can ask in any order, and only the set of facts gathered matters. Showing the path as a tree on the feedback screen can come later.

### Order of implementation (keep it small)

1. ~~Diagnosis right or wrong~~ (done in Sprint 1).
2. **Sprint 2:**
   - ~~History checklist, communication feedback based on the rubric, overall score~~ (done).
   - Diagnostic path feedback for **one hand-written case**: pertinent negatives, a hand-written and reviewed differential table, comparison and feedback text.
3. **Later:**
   - Generate case cards from Synthea. Synthea gives symptoms, history and risk factors, but **no differentials**. After a Synthea case is added, the team writes its differential table by hand, followed by a medical review. There is no generation script for this.
4. **Bad-news cases:** one case with a serious diagnosis. After the conversation, an AI reviews the transcript and gives a few sentences of feedback per SPIKES step, including how well the student responded to emotions (NURSE): what went well and what to try next time.

**Out of scope for now:** letter grades, a tree visualisation of the path, clinical decision rules (e.g. HEART score), follow-up visits, family members in the conversation.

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
pnpm test         # unit tests (scoring logic, from Sprint 2)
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
    feedback/page.tsx     # diagnostic path feedback (Sprint 2, planned)
    api/chat/route.ts     # server: builds prompt, streams patient reply (Gemini)
    api/feedback/route.ts # server: comparison + feedback text (Sprint 2, planned)
  components/             # chat UI components (Interview, ChatMessages, ChatInput, DiagnosisPanel incl. score display)
  lib/
    case.ts               # case card type (the contract), loader
    prompt.ts             # builds system prompt from case + personality + rules
    llm.ts                # model choice (patient + scoring), token limits, Gemini client, chat and scoring configs, message conversion
    ui-stream.ts          # turns Gemini's text chunks into the stream format useChat reads
    i18n.ts               # loads the user-facing text from data/ui/
    scoring.ts            # diagnosis check, history checklist, communication scoring, overall score (AI call + fallback); discriminating facts next
    scoring.test.ts       # unit tests for scoring (Sprint 2, planned)
data/
  cases/                  # case cards <id>.json (1.json, 2.json, …), incl. facts and differential table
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
- Scoring costs one extra AI call per conversation (history checklist + communication in one call). The differential comparison will be plain code and free.
- Run evals on purpose, not on every save, and start with a small set of test conversations.

## Turn-taking

- The student can interrupt: sending a new message while the patient is still replying stops the current reply.
- The patient interrupting the student is **out of scope** for now. It only makes sense with voice.

## Sprint plan (parallel tracks)

Each track only depends on the case card format, so work in one track doesn't block another. For Sprint 2, **agree on the new case card fields first** (fact IDs, negatives, `differentials`, `reviewed`), then the tracks can work in parallel.

| Track | Sprint 1 (done) | Sprint 2 (now) | Later |
|---|---|---|---|
| **Chat UI** | Chat window, streaming, stop button, nice design | Done: score panel (overall, history, communication criteria). Next: missed / overlooked facts | path as a tree |
| **Patient & prompt** | 7 hand-written case cards + 4 personalities + the rules | Add fact IDs + pertinent negatives to the case card | More personalities; research how real patients behave |
| **Diagnosis & feedback** | Pick from a list → right/wrong | Done: fact detection (history checklist), communication rubric scoring, overall score. Next: differential table (AI generated from the cases generated by Synthea), comparison in `scoring.ts` + tests, feedback text | |
| **Breaking bad news** | — | — | 1 case with a serious diagnosis + SPIKES/NURSE feedback |
| **Data** | — | — | — |
| **Evals** | — | — | Scripted test conversations + automatic checks (reuse fact detection) |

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
- Scoring logic is plain, tested code. AI is only used where language understanding is needed (fact detection, communication scoring, phrasing feedback).
- Medical content (facts, differentials) is never shown to students without `reviewed: true`.

## Environment & secrets

- `.env.local` contains `GEMINI_API_KEY=...`. Optional: `GEMINI_MODEL=...` (patient model, default `gemini-3.5-flash-lite`), `SCORING_MODEL=...` (scoring model, defaults to the patient model), `MOCK_AI=true` (scoring uses the offline fallback instead of an AI call; the chat still calls Gemini). Never commit it. It must be in `.gitignore`.
- On Vercel, set the key in the project's environment variables.
- **Synthetic data only.** Never use real patient data.

## Workflow (GitLab)

- One milestone per sprint. Tasks are issues on the board (To Do / Doing / Done), labelled by track.
- Short branches (`feature/chat-stream`) are merged into `main` via merge request.
- Before merging, `pnpm build` and `pnpm test` pass and you can hold a conversation with the patient.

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
