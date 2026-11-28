import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadPersonalityProfile, type CaseCard, type HistoryCategory } from "./case";

const RULES_PATH = path.join(process.cwd(), "data", "prompts", "patient-rules.txt");

const CATEGORY_LABELS: Record<HistoryCategory, string> = {
  presenting_complaint: "Your current complaint",
  ideas_concerns_expectations: "What you think, worry about and hope for",
  past_medical_history: "Past illnesses",
  medication: "Medication",
  allergies: "Allergies",
  family_history: "Family",
  social_history: "Your life and habits",
  systems_review: "Other body symptoms",
};

/**
 * Builds the system prompt from rules + personality + case card.
 * The result depends only on the case, never on the conversation, so it is
 * identical across turns and can be prompt-cached.
 * The diagnosis and differentials are deliberately left out: the patient
 * must not know what it has.
 */
export async function buildSystemPrompt(c: CaseCard): Promise<string> {
  const [rules, personality] = await Promise.all([
    readFile(RULES_PATH, "utf8"),
    loadPersonalityProfile(c.personality),
  ]);

  const { name, age, sex, occupation } = c.patient;
  const factsByCategory = groupFacts(c);

  return [
    rules.trim(),
    "",
    "# Your personality",
    personality.prompt,
    "",
    "# Who you are (background for small talk; health-related details in it are shared only when asked)",
    `Name: ${name}. Age: ${age}. Sex: ${sex}.${occupation ? ` Job: ${occupation}.` : ""}`,
    c.lifeStory,
    "",
    "# The situation",
    c.setting,
    `Why you came (say this in your own words when the student asks why you came, and nothing more at first): ${c.openingComplaint}`,
    "",
    "# Facts about you (reveal only when asked)",
    factsByCategory,
  ].join("\n");
}

function groupFacts(c: CaseCard): string {
  const sections: string[] = [];
  for (const [category, label] of Object.entries(CATEGORY_LABELS)) {
    const facts = c.facts.filter((f) => f.category === category);
    if (facts.length === 0) continue;
    const lines = facts.map((f) => `- ${f.hidden ? "[HIDDEN] " : ""}${f.text}`);
    sections.push(`## ${label}\n${lines.join("\n")}`);
  }
  return sections.join("\n\n");
}
