/**
 * apply-answer.mjs — `applyAnswers` for one answer, against an empty
 * decisions file: what a suite about one decision needs.
 */

import { applyAnswers } from "../../src/core/decisions.mjs"

export function applyOneAnswer(config, decisions, answer) {
  return applyAnswers({
    config,
    decisionsFile: { version: 1, entries: [] },
    decisions,
    answers: { version: 1, answers: [answer] },
  })
}
