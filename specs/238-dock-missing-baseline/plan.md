# Plan: Let a project tell the dock hook that a missing baseline means empty

The setting lives in `design-delta.json`, the project's one committed config,
as `hook.missingBaseline` (`"record"` | `"empty"`); the schema gains a `hook`
object and `docs/config-reference.md` is regenerated. The generated hook stays
free of engine internals: it reads `design-delta.json` from the project root
it already changes to (the same file the `verify` it spawns loads), and an
unreadable or absent file leaves the default, since `verify` then fails loudly
on its own. With `"empty"`, `--before-edit` records nothing, and a missing
baseline reads as `[]`, so the normal path reports every finding as fresh and
saves only what is still in the empty baseline: nothing. Published surface: the
hook template and the config schema; `dock --check` will call an existing hook
stale until `dock` is re-run.
