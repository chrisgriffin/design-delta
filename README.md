# Design Delta

Design Delta is a command-line tool for design systems. Each component gets a contract, a JSON file listing its props, its parts and the design tokens they use. The tool reads the code and a saved snapshot of the design file, and reports every place either one disagrees with the contract.

Nothing compares design to code directly, so each finding names the side that disagrees with the contract. No model reads the code, and the same input gives the same report.

The [project page](https://chrisgriffin.io/projects/design-delta) explains the decisions behind the tool.

## Install

```bash
npm install --save-dev design-delta
npx design-delta init
```

Needs Node 22 or newer. `init` finds your components, contracts and token file, asks you to confirm each one and writes `design-delta.json`. Then it offers to draft a contract for each component from the code, and lists what it could not read. You don't need a design tool to start.

## A contract

One component per file:

```json
{
  "id": "button",
  "title": "Button",
  "sources": { "code": { "path": "components/button/button.tsx" } },
  "props": {
    "size": {
      "type": "enum",
      "values": ["sm", "md", "lg"],
      "default": "md",
      "required": false
    }
  },
  "anatomy": { "root": { "type": "container", "element": "button" } },
  "styles": {
    "root": { "base": { "borderRadius": { "token": "system.radius.full" } } }
  }
}
```

`anatomy` holds the structure and `styles` holds the token bindings. Token names come from your [DTCG](https://www.designtokens.org/tr/2025.10/format/) token file. If the code ships `large` instead of `lg`, `npx design-delta audit` says so:

```
ERROR — 1
  components/enum-values-mismatch (1)
    button  [code]: prop "size"'s enum values disagree with the contract — code adds "large"; contract has "lg" that code does not
```

JSON has no comments, so any key starting with `_` is yours for notes. The [authoring guide](./docs/contract-authoring-guide.md) covers every field.

## Run it in CI

```bash
npx design-delta verify
```

`verify` fails on an invalid contract, an error-level finding, or a run that checked nothing (no contract loaded, or a surface skipped; `--allow-skipped` lets that pass). It doesn't need a design tool. `--fail-on` changes the severity that fails the build, and `--fail-below` sets a minimum [health score](./docs/report-structure.md#health-score). The score covers only what was checked: with no contract, or no declared style to compare, there is no score, and each component whose styling wasn't checked is listed. There's a [GitHub Action](./docs/github-action.md) too.

## Findings

Every finding carries the id of the rule that raised it, like `styles/raw-value`. You can change any rule's severity in config or turn it off. The [rule reference](./docs/rules.md) lists them all, and [deferred rules](./docs/deferred-rules.md) lists what the tool doesn't check yet and why.

Some findings aren't a code fix. Maybe the contract is wrong, or the difference is intentional. `npx design-delta decide` opens a local page with a question for each group of those, each with a recommended answer. Accept, waive or track a finding and it's saved to your config as an exemption. Ask for a code or contract change and it goes to a file the resolve skill works through. A design change goes to the same file, for whoever owns the design file.

## Usage

```bash
# Set up
design-delta init         # write design-delta.json
design-delta scaffold     # draft a contract from a component's props
design-delta dock         # add a Claude Code hook and skills, and an AGENTS.md section

# Check
design-delta contracts    # validate every contract
design-delta audit        # compare code and design to the contracts
design-delta verify       # the CI gate
design-delta lint         # check the token system on its own
design-delta report       # write the findings to a file
design-delta decide       # answer the findings code can't clear

# Read the rendered pages
design-delta observe      # save which tokens move each component's styles

# Read the design file
design-delta gather       # print the plan for an agent to run
design-delta ingest       # turn what it gathered into a snapshot

# Explore
design-delta map          # what has a contract and what doesn't
design-delta impact       # everything that uses a component or token
design-delta query        # list literal CSS values
design-delta snapshot     # record the current state
design-delta movers       # what changed since the snapshot
design-delta mcp          # serve contracts and tokens to an agent, read-only
```

Every command and flag is in the [CLI docs](./docs/cli.md). Every config field is in the [config reference](./docs/config-reference.md). All of them are optional, and an unknown key is an error.

## Rendered styles

The styles check reads a component's stylesheet. Utility classes and CSS-in-JS have none, so `observe` opens the page that renders the component in a headless browser, changes each CSS custom property, and saves which styles move. A style no property moves is hardcoded, and `audit` reports it. It reads each page at rest, on hover, on keyboard focus, pressed, checked, disabled, and in dark mode. Name the pages under [`rendered`](./docs/cli.md#observe--save-the-rendered-styles-of-each-configured-page) in the config, install `playwright-core`, and start your own server first.

## Design tools

The engine knows nothing about Figma. A design tool plugs in as a provider, and Figma is the first one written. The tool never connects to Figma itself. An agent runs the plan `gather` prints, and `audit` reads the snapshot `ingest` saves. When a provider can't read something, the report says it was skipped and why.

To add one, see the [provider contract](./docs/provider-contract.md). React is the first framework, and the [adapter contract](./docs/framework-adapter-contract.md) covers adding another.

## Agent skills

The package ships skills for Claude Code. `init` and `dock` link them into your project, so upgrading the package updates the ones already linked. A skill added in a new release is linked only once you run `dock` again. `design-delta dock --check` fails when a link is missing or out of date. Agents other than Claude Code read `AGENTS.md`, so `dock` also writes a design-delta section into yours, between two markers it alone rewrites.

| Skill                                                                      | What it does                                                         |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| [`design-delta`](./skills/design-delta/SKILL.md)                           | Runs and reads an audit, and picks the right skill for the task      |
| [`design-delta-adopt`](./skills/design-delta-adopt/SKILL.md)               | Sets up a project that has never used it, through to CI              |
| [`design-delta-author`](./skills/design-delta-author/SKILL.md)             | Writes a contract, and asks when the API is unclear                  |
| [`design-delta-build`](./skills/design-delta-build/SKILL.md)               | Builds the component from its contract                               |
| [`design-delta-build-design`](./skills/design-delta-build-design/SKILL.md) | Builds it in the design tool                                         |
| [`design-delta-docs`](./skills/design-delta-docs/SKILL.md)                 | Writes its documentation page                                        |
| [`design-delta-token`](./skills/design-delta-token/SKILL.md)               | Adds, renames, deprecates or removes a token                         |
| [`design-delta-refresh`](./skills/design-delta-refresh/SKILL.md)           | Updates the design snapshot                                          |
| [`design-delta-resolve`](./skills/design-delta-resolve/SKILL.md)           | Fixes what code can fix, and hands you the rest through `decide`     |
| [`design-delta-doctor`](./skills/design-delta-doctor/SKILL.md)             | Tests the engine against a real project. For maintainers, not linked |

To use the skills without linking them into a project, install them as a Claude Code plugin from this repo's marketplace file, [`.claude-plugin/marketplace.json`](./.claude-plugin/marketplace.json). The plugin carries every skill above except `design-delta-doctor`. The skills drive the `design-delta` CLI, so the project still needs the package. The plugin follows this repo's default branch, which can be ahead of the version a project installed; the stubs `init` and `dock` write always match the installed version.

```
/plugin marketplace add chrisgriffin/design-delta
/plugin install design-delta@design-delta
```

## Layout

```
src/core/       findings, rules, config and decisions
src/sources/    reads the code
  react/        the React adapter
  rendered/     reads styles from a page in a browser
src/spec/       loads and validates contracts
src/providers/  reads a design tool's output
  figma/        the Figma provider
src/modules/    compares the two to the contracts
src/cli/        the design-delta command
```

A [test](./__tests__/layering.test.js) fails the build when a layer imports one it shouldn't. [How it works](./docs/architecture.md) and [ADR-001](./docs/adr/ADR-001-modular-rewrite.md) explain why.

## Development

```bash
npm run verify
```

That runs everything CI does except two checks: a size check on `CLAUDE.md`, and Knip, which you run with `npx --yes knip@6.46.1`.

The engine was private through 0.26.0, so this repo's history starts there. An `#N` in older code or docs points at the original tracker.
