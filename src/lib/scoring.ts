import { readFile } from "node:fs/promises";
import path from "node:path";
import { generateText } from "ai";
import {
  loadRubric,
  type CaseCard,
  type CaseFact,
  type Rubric,
} from "./case";
import {
  SCORING_MAX_OUTPUT_TOKENS,
  isMockMode,
  scoringModel,
  scoringProviderOptions,
} from "./llm";

const SCORING_PROMPT_PATH = path.join(process.cwd(), "data", "prompts", "history-scoring.txt");

export interface DiagnosisResult {
  correct: boolean;
  correctDiagnosis: string;
}

export interface TranscriptMessage {
  role: "user" | "assistant";
  text: string;
}

export interface FactsScore {
  covered: number;
  total: number;
  percentage: number;
}

export interface CriterionFeedback {
  id: string;
  framework: string;
  name: string;
  score: number;
  maxScore: number;
  comment: string;
}

export interface CommunicationFeedback {
  score: number;
  maxScore: number;
  percentage: number;
  summary: string;
  strengths: string[];
  improvements: string[];
  criteria: CriterionFeedback[];
}

export interface SubmissionResult extends DiagnosisResult {
  overallPercentage: number;
  facts: FactsScore;
  communication: CommunicationFeedback;
}

/** Exact match against the case card diagnosis. */
export function checkDiagnosis(c: CaseCard, choice: string): DiagnosisResult {
  return {
    correct: normalise(choice) === normalise(c.diagnosis.name),
    correctDiagnosis: c.diagnosis.name,
  };
}

/** The options the student picks from: true diagnosis + differentials, shuffled. */
export function diagnosisOptions(c: CaseCard): string[] {
  const options = [c.diagnosis.name, ...c.differentials];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return options;
}

/**
 * Scores the full interview across all three components:
 * 1. Diagnosis correctness (100% if right, 0% if wrong).
 * 2. Important facts uncovered (covered / total).
 * 3. Communication feedback rubric (Calgary-Cambridge, exam rating scales, SPIKES & NURSE).
 */
export async function scoreInterview(
  c: CaseCard,
  choice: string,
  transcript: TranscriptMessage[],
): Promise<SubmissionResult> {
  const diagnosis = checkDiagnosis(c, choice);
  const { facts, communication } = await evaluateTranscript(c, transcript);
  const overallPercentage = computeOverallPercentage(diagnosis, facts, communication);

  return {
    ...diagnosis,
    overallPercentage,
    facts,
    communication,
  };
}

function computeOverallPercentage(
  diagnosis: DiagnosisResult,
  facts: FactsScore,
  communication: CommunicationFeedback,
): number {
  const diagnosisPercentage = diagnosis.correct ? 100 : 0;
  if (facts.total === 0) {
    return Math.round((diagnosisPercentage + communication.percentage) / 2);
  }
  return Math.round((diagnosisPercentage + facts.percentage + communication.percentage) / 3);
}

async function evaluateTranscript(
  c: CaseCard,
  transcript: TranscriptMessage[],
): Promise<{ facts: FactsScore; communication: CommunicationFeedback }> {
  const targetFacts = selectTargetFacts(c);
  const rubric = await loadRubric(c.rubric ?? "default");
  const formattedTranscript = formatTranscript(transcript);

  if (!formattedTranscript) {
    return {
      facts: buildFactsScore(targetFacts, new Map()),
      communication: buildEmptyCommunication(rubric),
    };
  }

  if (isMockMode()) {
    return {
      facts: buildFactsScore(targetFacts, matchFactsByKeywords(targetFacts, formattedTranscript)),
      communication: fallbackCommunicationFeedback(rubric, transcript),
    };
  }

  try {
    const scoringPrompt = await readFile(SCORING_PROMPT_PATH, "utf8");
    const { text } = await generateText({
      model: scoringModel(),
      system: scoringPrompt.trim(),
      prompt: [
        "## Case context",
        `Setting: ${c.setting}`,
        `Bad-news case: ${c.badNews ? "yes" : "no"}`,
        "",
        "## Conversation transcript",
        formattedTranscript,
        "",
        "## Important facts to check",
        JSON.stringify(targetFacts.map((f) => ({ id: f.id, text: f.text }))),
        "",
        "## Communication rubric criteria",
        JSON.stringify(rubric.criteria),
      ].join("\n"),
      maxOutputTokens: SCORING_MAX_OUTPUT_TOKENS,
      providerOptions: scoringProviderOptions,
    });

    const parsed = parseScoringResponse(text, rubric);
    if (parsed) {
      return {
        facts: buildFactsScore(
          targetFacts,
          parsed.foundById ?? matchFactsByKeywords(targetFacts, formattedTranscript),
        ),
        communication: parsed.communication ?? fallbackCommunicationFeedback(rubric, transcript),
      };
    }
    console.warn("History scoring returned unexpected output, falling back to heuristic scoring.");
  } catch (err) {
    console.warn("History scoring AI call failed, falling back to heuristic scoring.", err);
  }

  return {
    facts: buildFactsScore(targetFacts, matchFactsByKeywords(targetFacts, formattedTranscript)),
    communication: fallbackCommunicationFeedback(rubric, transcript),
  };
}

function selectTargetFacts(c: CaseCard): CaseFact[] {
  const important = c.facts.filter((f) => f.important);
  return important.length > 0 ? important : c.facts;
}

function formatTranscript(transcript: TranscriptMessage[]): string {
  return transcript
    .filter((m) => typeof m.text === "string" && m.text.trim().length > 0)
    .map((m) => `${m.role === "user" ? "Student" : "Patient"}: ${m.text.trim()}`)
    .join("\n");
}

function buildFactsScore(targetFacts: CaseFact[], foundById: Map<string, boolean>): FactsScore {
  const total = targetFacts.length;
  const covered = targetFacts.filter((fact) => Boolean(foundById.get(fact.id))).length;
  const percentage = total > 0 ? Math.round((covered / total) * 100) : 0;
  return { covered, total, percentage };
}

function buildEmptyCommunication(rubric: Rubric): CommunicationFeedback {
  const criteria: CriterionFeedback[] = rubric.criteria.map((c) => ({
    id: c.id,
    framework: c.framework,
    name: c.name,
    score: 0,
    maxScore: c.maxScore,
    comment: "No conversation took place to evaluate.",
  }));
  const maxScore = criteria.reduce((sum, c) => sum + c.maxScore, 0);
  return {
    score: 0,
    maxScore,
    percentage: 0,
    summary: "No interview messages were recorded before submitting the diagnosis.",
    strengths: [],
    improvements: ["Start by greeting the patient and taking a structured history before diagnosing."],
    criteria,
  };
}

interface ParsedScoringPayload {
  results?: Array<{ id?: unknown; found?: unknown }>;
  communication?: {
    criteria?: Array<{ id?: unknown; score?: unknown; comment?: unknown }>;
    summary?: unknown;
    strengths?: unknown;
    improvements?: unknown;
  };
}

function parseScoringResponse(
  raw: string,
  rubric: Rubric,
): { foundById: Map<string, boolean> | null; communication: CommunicationFeedback | null } | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  let data: ParsedScoringPayload;
  try {
    data = JSON.parse(cleaned) as ParsedScoringPayload;
  } catch {
    return null;
  }

  let foundById: Map<string, boolean> | null = null;
  if (Array.isArray(data.results)) {
    foundById = new Map<string, boolean>();
    for (const entry of data.results) {
      if (typeof entry.id === "string" && typeof entry.found === "boolean") {
        foundById.set(entry.id, entry.found);
      }
    }
  }

  let communication: CommunicationFeedback | null = null;
  if (data.communication && Array.isArray(data.communication.criteria)) {
    const byId = new Map(
      data.communication.criteria
        .filter((c): c is { id: string; score: number; comment?: unknown } =>
          typeof c.id === "string" && typeof c.score === "number" && Number.isFinite(c.score),
        )
        .map((c) => [c.id, c]),
    );

    const criteria: CriterionFeedback[] = rubric.criteria.map((rubricItem) => {
      const evaluated = byId.get(rubricItem.id);
      const rawScore = evaluated ? Math.round(evaluated.score) : 0;
      const clampedScore = Math.max(0, Math.min(rubricItem.maxScore, rawScore));
      const comment =
        evaluated && typeof evaluated.comment === "string" && evaluated.comment.trim()
          ? evaluated.comment.trim()
          : "";
      return {
        id: rubricItem.id,
        framework: rubricItem.framework,
        name: rubricItem.name,
        score: clampedScore,
        maxScore: rubricItem.maxScore,
        comment,
      };
    });

    const score = criteria.reduce((sum, c) => sum + c.score, 0);
    const maxScore = criteria.reduce((sum, c) => sum + c.maxScore, 0);
    const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

    communication = {
      score,
      maxScore,
      percentage,
      summary:
        typeof data.communication.summary === "string" ? data.communication.summary.trim() : "",
      strengths: toStringArray(data.communication.strengths),
      improvements: toStringArray(data.communication.improvements),
      criteria,
    };
  }

  if (!foundById && !communication) return null;
  return { foundById, communication };
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((s) => s.trim());
}

/** Heuristic fallback for mock mode or when the LLM scorer is unavailable. */
function fallbackCommunicationFeedback(
  rubric: Rubric,
  transcript: TranscriptMessage[],
): CommunicationFeedback {
  const studentTurns = transcript.filter((m) => m.role === "user").map((m) => m.text.toLowerCase());
  const studentText = studentTurns.join(" ");

  const hasGreeting = /\b(hello|hi|good morning|good afternoon|good evening|my name|doctor|student)\b/.test(studentText);
  const hasOpenQuestions = /\b(tell me|what brings|how does|describe|can you explain|walk me through)\b/.test(studentText);
  const hasIceOrEmpathy = /\b(worry|worried|concern|scared|understand|sorry|sounds hard|expect|hoping|think it might)\b/.test(studentText);
  const hasClosingOrSummary = /\b(summary|summarise|summarize|anything else|questions|next step|plan)\b/.test(studentText);
  const turnScore = Math.min(3, Math.floor(studentTurns.length / 2));

  const scoreById: Record<string, { score: number; comment: string }> = {
    "cc-initiating": {
      score: Math.min(5, (hasGreeting ? 2 : 0) + (hasClosingOrSummary ? 1 : 0) + Math.min(2, turnScore)),
      comment: hasGreeting
        ? "Greeted the patient; make sure to signpost transitions and summarise at the end."
        : "No clear greeting or introduction detected at the start of the interview.",
    },
    "cc-gathering": {
      score: Math.min(5, (hasOpenQuestions ? 2 : 1) + (hasIceOrEmpathy ? 1 : 0) + Math.min(2, turnScore)),
      comment: hasOpenQuestions
        ? "Used open questioning; continue checking the patient's ideas, concerns, and expectations."
        : "Relied mostly on brief or closed prompts; try starting with broader open questions.",
    },
    "scale-clarity": {
      score: Math.min(5, 2 + Math.min(3, studentTurns.length > 0 ? 2 : 0)),
      comment: "Asked questions in plain language; keep each turn focused on one clear topic.",
    },
    "scale-relationship": {
      score: Math.min(5, 1 + (hasGreeting ? 1 : 0) + (hasIceOrEmpathy ? 2 : 0) + Math.min(1, turnScore)),
      comment: hasIceOrEmpathy
        ? "Showed attentiveness to the patient's perspective."
        : "Consider explicitly acknowledging the patient's feelings and worries.",
    },
    "spikes-nurse": {
      score: Math.min(5, 1 + (hasIceOrEmpathy ? 3 : 0) + (hasClosingOrSummary ? 1 : 0)),
      comment: hasIceOrEmpathy
        ? "Addressed patient concerns/emotions; use NURSE steps to name and explore feelings further."
        : "Limited exploration of emotion or worry; try NURSE (Naming, Understanding, Supporting).",
    },
  };

  const criteria: CriterionFeedback[] = rubric.criteria.map((c) => {
    const fallback = scoreById[c.id] ?? {
      score: Math.min(c.maxScore, 2 + turnScore),
      comment: "Evaluated with offline heuristic scoring.",
    };
    return {
      id: c.id,
      framework: c.framework,
      name: c.name,
      score: Math.max(0, Math.min(c.maxScore, fallback.score)),
      maxScore: c.maxScore,
      comment: fallback.comment,
    };
  });

  const score = criteria.reduce((sum, c) => sum + c.score, 0);
  const maxScore = criteria.reduce((sum, c) => sum + c.maxScore, 0);
  const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

  const strengths: string[] = [];
  if (hasGreeting) strengths.push("Opened with a greeting or introduction.");
  if (hasOpenQuestions) strengths.push("Used open-ended questions to let the patient explain.");
  if (hasIceOrEmpathy) strengths.push("Checked in on the patient's concerns or feelings.");
  if (strengths.length === 0) strengths.push("Completed an interview with the patient before diagnosing.");

  const improvements: string[] = [];
  if (!hasGreeting) improvements.push("Introduce yourself and set the agenda at the start (Calgary-Cambridge).");
  if (!hasIceOrEmpathy) improvements.push("Ask about ideas, concerns, and expectations and validate emotions (NURSE).");
  if (!hasClosingOrSummary) improvements.push("Summarise key findings and ask if the patient has questions before closing.");
  if (improvements.length === 0) improvements.push("Keep refining open-to-closed questioning and empathic responses.");

  return {
    score,
    maxScore,
    percentage,
    summary: `Offline heuristic communication evaluation (${studentTurns.length} student turn${studentTurns.length === 1 ? "" : "s"}). Run without MOCK_AI=true for full AI feedback across Calgary-Cambridge, exam rating scales, and SPIKES/NURSE.`,
    strengths,
    improvements,
    criteria,
  };
}

const STOPWORDS = new Set([
  "about", "after", "again", "against", "almost", "along", "also", "although", "always",
  "around", "because", "been", "before", "being", "between", "both", "came", "come", "comes",
  "could", "does", "done", "during", "each", "either", "every", "feel", "feels", "felt",
  "from", "getting", "goes", "going", "good", "have", "having", "hers", "herself", "himself",
  "into", "just", "known", "last", "less", "like", "little", "made", "make", "many", "maybe",
  "more", "most", "much", "near", "never", "next", "none", "nothing", "often", "only", "other",
  "otherwise", "over", "passed", "past", "perhaps", "quite", "really", "recent", "same",
  "says", "several", "since", "slightly", "some", "someone", "something", "sometimes", "started",
  "still", "such", "takes", "than", "that", "their", "them", "then", "there", "these", "they",
  "things", "think", "thinks", "this", "those", "three", "through", "time", "times", "told",
  "took", "towards", "twice", "under", "until", "very", "want", "wants", "well", "went",
  "were", "what", "when", "where", "which", "while", "with", "without", "would", "years",
  "yesterday",
]);

/** Deterministic fallback for mock mode or when the LLM scorer is unavailable. */
export function matchFactsByKeywords(
  facts: CaseFact[],
  transcriptText: string,
): Map<string, boolean> {
  const hay = transcriptText.toLowerCase();
  const matches = new Map<string, boolean>();

  for (const fact of facts) {
    const keywords = Array.from(
      new Set(
        fact.text
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length >= 4 && !STOPWORDS.has(w)),
      ),
    );
    if (keywords.length === 0) {
      matches.set(fact.id, false);
      continue;
    }
    const hitCount = keywords.filter((kw) => hay.includes(kw)).length;
    const threshold = keywords.length <= 2 ? 1 : 2;
    matches.set(fact.id, hitCount >= threshold);
  }

  return matches;
}

const normalise = (s: string) => s.trim().toLowerCase();
