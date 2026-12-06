// What the page says when a send-back note is drafted from the rules alone (Phase 5, task 3). A pure
// module with no imports, so the browser bundle can read the same words the server means.

/** Why a note was drafted from the rules alone. */
export type NoteWhy = "off" | "cap" | "budget" | "unavailable";

/** The plain message for each reason. */
export const NOTE_WHY_MESSAGES: Record<NoteWhy, string> = {
  off: "Drafted from the rules: the AI Gateway is off here.",
  cap: "Drafted from the rules: today's AI drafts for you are used. Try again tomorrow, or edit this one.",
  budget: "Drafted from the rules: today's AI budget is spent, so no model was asked.",
  unavailable: "Drafted from the rules: the model's draft didn't check out.",
};
