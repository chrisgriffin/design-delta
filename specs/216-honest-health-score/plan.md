# Plan

Node ESM, no new dependency. `typescript` stays the optional peer the readers already load.

## Design

- `src/sources/react/styling.mjs` (new, the framework adapter's folder): which ways a file sets styling, from syntax alone. Reuses `resolveTypeScript`. The existing tree census cannot answer this: it drops attributes on components and on a tag it cannot resolve.
- `src/sources/react/adapter.mjs`: exports it, so `cli/` reaches it through the adapter.
- `src/modules/styles.mjs`: the rule and `runUnreadStylingCheck`, pure, beside the other styles rules.
- `src/cli/commands/audit.mjs`: runs the census in the styles surface.
- `src/core/health-score.mjs`: ungraded pillars, the total, the reason.
- `src/core/report.mjs`, `src/cli/commands/{verify,report}.mjs`: print them. The pillar breakdown is one function, shared.
- `src/core/piles.mjs`, `src/core/recommendations.mjs`: the rule's pile and advice.

## Edge cases

| Case                                     | Behavior                                                                 | Test                                 |
| ---------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------ |
| No contract, tokens present              | no score, "no contract loaded"                                           | core-health-score, unchecked-styling |
| Contracts, no style declaration          | no score, "no style declaration was read"                                | same                                 |
| Contracts and styles, no tokens          | score over 70 points, tokens "not checked"                               | core-health-score                    |
| `--fail-below 0` with no score           | fails                                                                    | unchecked-styling                    |
| `--staged`                               | `null` score as today, its own reason                                    | cli-staged                           |
| No `typescript`                          | the rule is skipped with its reason, and an exemption on it is not stale | unchecked-styling                    |
| `className={className}`, `cn(className)` | not reported                                                             | unchecked-styling                    |
| A file that cannot be read               | no finding; the props census reports it                                  | unchecked-styling                    |

## Surfaces touched

- docs/rules.md — regenerated for the new rule
- docs/report-structure.md — how the score treats an unchecked part
- docs/cli.md — `verify --json` fields, `--fail-below`, the JSON of `audit`
- docs/github-action.md — when `health-score` is empty
- docs/framework-adapter-contract.md — the adapter's new member
- README.md — what `verify` says about unread styling
- CHANGELOG.md — written by the release from the commits
