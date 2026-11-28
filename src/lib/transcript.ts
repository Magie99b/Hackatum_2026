import type { UIMessage } from "ai";
import type { TranscriptMessage } from "./scoring";

/**
 * Stage directions and sound cues the patient must not produce ("[laughs]", "(chuckles)",
 * "*sighs*"). The prompt forbids them; this removes any that slip through, from the model
 * or from the Talk-mode transcription. Patients don't speak in brackets or asterisks, so any
 * short bracketed or starred aside goes; round brackets only when they hold a cue word.
 */
const CUE_WORDS =
  "laugh|laughs|laughing|laughter|chuckle|chuckles|chuckling|giggle|giggles|giggling|sigh|sighs|sighing|" +
  "smile|smiles|smiling|grin|grins|grinning|cough|coughs|coughing|clears? throat|sniff|sniffs|sniffles|" +
  "groan|groans|wince|winces|shrug|shrugs|nod|nods|pause|pauses|sob|sobs|crying|cries";
const CUES = new RegExp(
  `\\s*(\\[[^\\]\\n]{1,40}\\]|\\*[^*\\n]{1,40}\\*|\\((?:[^)\\n]{0,20}\\b)?(?:${CUE_WORDS})\\b[^)\\n]{0,20}\\))`,
  "gi",
);

/** Removes stage directions and sound cues from a patient's or student's text. */
export function stripCues(text: string): string {
  return text.replace(CUES, "").replace(/^\s+/, "");
}

/** The plain text of one chat message, without stage directions. */
export function messageText(m: UIMessage): string {
  return stripCues(m.parts.map((p) => (p.type === "text" ? p.text : "")).join(""));
}

/** The conversation as plain student/patient turns, without empty messages. */
export function toTranscript(messages: UIMessage[]): TranscriptMessage[] {
  return messages
    .filter((m): m is UIMessage & { role: "user" | "assistant" } => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role, text: messageText(m).trim() }))
    .filter((m) => m.text.length > 0);
}
