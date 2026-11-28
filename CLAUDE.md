# CLAUDE.md

## Project overview

**Virtual Interview Patient (VIP)** lets medical students practise patient interviews with an AI-simulated patient.
The problem it solves: there are only a few training patients (paid professional actors) but many students.
The app is for students **internationally**, so don't build anything specific to one country or school system into the core. Country- or school-specific criteria are configuration, not code.

- **Status:** idea → building the first prototype
- **Goal right now:** a student chats with one AI patient in the browser, then guesses the diagnosis and is told if it's right or wrong.
- **Way of working:** small sprints. Every sprint ends with something that runs and can be shown. **Cut scope early.** Simple and working beats complete.

## How it works

```
Case card (JSON)  +  Personality (.txt)  →  System prompt  →  Chat with AI patient  →  Student picks diagnosis  →  Feedback
```

1. **Case card**: one patient: demographics, symptoms, past illnesses, medication, a short life story (job, family, habits such as smoking) and the true diagnosis. Hand-written at first, generated from Synthea later.
2. **Personality**: a plain `.txt` file describing how the patient talks and behaves, e.g. anxious, chatty, someone who downplays everything, or dry humour combined with downplaying. A form for creating these comes later.
3. **System prompt**: built from case card + personality + the fixed behaviour rules below.
4. **Chat**: the student interviews the patient and the replies stream in.
5. **Diagnosis**: the student clicks "I know what it is", picks a diagnosis and gets feedback (see Scoring system).

**The case card is the contract between all parts.** UI, prompts, data and scoring only talk to each other through it, so they can be built in parallel without blocking each other. Its format lives in `src/lib/case.ts`, and changes to it must be agreed by the team.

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

**Order of implementation (keep it small):**
1. **Now:** diagnosis right or wrong, plus a checklist of which history items from the case card the student asked about.
2. **Later:** short AI feedback on communication after the conversation, based on the rubric (Calgary–Cambridge by default).
3. **Bad-news cases:** one case with a serious diagnosis. After the conversation, an AI reviews the transcript and gives a few sentences of feedback per SPIKES step, including how well the student responded to emotions (NURSE): what went well and what to try next time.

**Out of scope for now:** points or grades, follow-up visits, family members in the conversation.

## Tech stack

- **Language:** TypeScript
- **Framework:** Next.js (App Router). The pages and the server-side API routes live in one project.
- **UI:** Tailwind CSS + shadcn/ui components
- **AI:** Google Gemini (Flash) via the official `@google/genai` SDK, using `chats.create` + `sendMessageStream`. The Vercel AI SDK (`ai`, `@ai-sdk/react`) is used only for the chat UI (`useChat`) and its stream format. AI calls run **only on the server** in `src/app/api/`. The API key never reaches the browser.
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
    api/chat/route.ts     # server: builds prompt, streams patient reply
  components/             # chat UI components
  lib/
    case.ts               # case card type (the contract), loader
    prompt.ts             # builds system prompt from case + personality + rules
    llm.ts                # model choice, token limits
    scoring.ts            # diagnosis check + history checklist
data/
  cases/                  # case cards (*.json)
  personalities/          # personality descriptions (*.txt)
  rubrics/                # feedback criteria (generic default + school-specific scales)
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
- Run evals on purpose, not on every save, and start with a small set of test conversations.

## Turn-taking

- The student can interrupt: sending a new message while the patient is still replying stops the current reply.
- The patient interrupting the student is **out of scope** for now. It only makes sense with voice.

## Sprint plan (parallel tracks)

Each track only depends on the case card format, so work in one track doesn't block another.

| Track | Sprint 1 (prototype) | Next |
|---|---|---|
| **Chat UI** | Chat window, streaming, stop button | Nicer design, case selection |
| **Patient & prompt** | 1 hand-written case card + 1 personality + the rules | More personalities; research how real patients behave |
| **Diagnosis & feedback** | Pick from a list → right/wrong | History checklist, then AI communication feedback based on the rubric |
| **Breaking bad news** | — | 1 case with a serious diagnosis + SPIKES/NURSE feedback after the conversation |
| **Data** | — | Generate case cards from Synthea |
| **Evals** | — | Scripted test conversations + automatic checks |

## Evaluation (showing that the patient behaves correctly)

`evals/` contains scripted student questions per case. Each reply is checked automatically by code and by an AI judge:
- **Disclosure:** did the patient reveal facts it wasn't asked about?
- **Language:** did it use medical terms or name the diagnosis?
- **Consistency:** did it invent facts that aren't on the case card, or contradict itself?
- **Reaction:** does the patient react in line with its personality, and respond to empathy or bluntness?

Run the evals after every prompt change and keep the results so improvements can be shown.

## Out of scope for now (cut early!)

Fine-tuning (prompting first, and only consider fine-tuning with real eval data), voice, the patient interrupting, user accounts, a database, a personality form, a points system, and a diagnosis engine.

**Languages:** the app and the patient are English-only for now. Keep all user-facing text and prompts in files, not hard-coded, so other languages can be added later.

## Conventions

- Choose the simplest solution that works. Ask before adding a dependency.
- Small components and functions with clear names. Comments explain *why*.
- Prompt text lives in files (`data/`, `src/lib/prompt.ts`), not scattered through components.

## Environment & secrets

- `.env.local` contains `GEMINI_API_KEY=...` (optionally `GEMINI_MODEL=...`). Never commit it. It must be in `.gitignore`.
- On Vercel, set the key in the project's environment variables.
- **Synthetic data only.** Never use real patient data.

## Workflow (GitLab)

- One milestone per sprint. Tasks are issues on the board (To Do / Doing / Done), labelled by track.
- Short branches (`feature/chat-stream`) are merged into `main` via merge request.
- Before merging, `pnpm build` passes and you can hold a conversation with the patient.

## References

- Synthea: https://github.com/synthetichealth/synthea (conditions use SNOMED CT codes)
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
