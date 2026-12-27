---
status: accepted
date: 2026-12-24
---

# ADR-007: Styles are also checked in the rendered page

## Context

The styles check reads one stylesheet per contract, as text. That covers plain
CSS, CSS Modules and SCSS written close to CSS. It does not cover:

- **Utility classes.** There is no stylesheet to name. On shadcn/ui's Button a
  hardcoded red background and a 37px height both passed.
- **CSS-in-JS**, for the same reason.
- **Preprocessor features.** A Sass mixin's output is not in the source, so
  the check reports bindings as missing that are there.
- **The cascade.** A later rule can override a bound value with a literal, and
  the text of one file cannot show it.

A parser per styling technology would close these one at a time, and each
would stay a guess about what the browser does. The browser already resolves
all of them to one thing: the computed style of an element. A computed value
alone is not enough, though. `rgb(23, 23, 23)` may come from a token or be
typed by hand, and the two look the same.

Two earlier decisions bound the answer. An audit reads a tool's output and
never runs the tool, the shape ADR-003 set for the design side: gather, save a
snapshot, audit the snapshot. And no check compares pictures (ADR-001 D1).

## Decision

### 1. Change a token, and watch what moves

A token reaches the page as a CSS custom property. Set it to an improbable
value on the elements around the component and read the component's computed
styles again. A style that changed **follows** that token. One that changes
for no custom property the page has is **fixed**: somebody typed it.

The test is only "changed or not". The value a style changes to is never
compared, so rounding, color spaces and units cannot cause a finding. A
hardcoded color equal to the token's value is still caught, because it does
not move.

The details that make this honest:

- The property is set on the component's **ancestors**, never on the component.
  A component that redeclares a token as its own literal then reads as fixed,
  which it is.
- **A theme given to the component itself is the exception.** A card with
  `data-theme="light"` gets every token from the page's rule for that theme, so
  what the rule gives is changed on the card too. A rule counts as a theme when
  it gives a token the component does not use, at rest or in a state. An inline
  style never does, nor a reset that matches every element.
- **A background's gradient is read as well as its color**, so a color painted
  by a gradient is compared like one. A picture has no color to give and is
  left out.
- Several values are tried, a color, a length, two numbers and a word, so
  a style whose value happens to equal one of them is not missed. The first is the token's own
  value with its numbers changed, so a color stored as bare channels works.
- A value that is valid nowhere is tried first. In `1px solid var(--line)` it
  voids the width along with the color, so a style that only ever resets does
  not count as following the token.
- Values are read as **computed**, not as laid out, so a height that grows with
  its padding does not read as following the padding's token.
- Transitions and animations are off during the test. A color that takes 150ms
  to change would otherwise read as fixed.
- The rest of the page is hidden meanwhile. A change above the component
  restyles everything that is displayed, thousands of times over on a heavy
  page. If hiding it resizes a container above the component, or changes one
  of its styles, the page stays whole: a container rule can switch to another
  token with the same value, which no style shows.
- Everything happens in one synchronous step in the page, and every change is
  undone.

### 2. `observe` opens the browser, `audit` does not

`design-delta observe` opens each page the config names in a headless browser
and writes `rendered-styles.json` beside the design snapshots. `audit`,
`verify` and `report` read that file. They never open a browser, run a build or
start a server; the project starts its own pages.

The snapshot holds facts about the page, not judgments: for each element, each
style's value and the custom properties it follows. The contract is compared
at audit time, so editing a contract does not need a new observation.

### 3. A page is a plain URL

The config maps a contract to a URL and to a selector per anatomy element. The
engine names no component workshop. A workshop's page works because it is a
URL, the same as any route.

### 4. The driver is an optional peer

`playwright-core` (or `playwright`) is loaded from the project when `observe`
runs, the way `typescript` already is. Nothing is added to the runtime
dependencies, and a project that never observes installs nothing.

### 5. What is reported

A declared binding is judged as follows, using the base styles plus the
variants that match the rendered props.

| What the page shows                              | Rule                               | Severity |
| ------------------------------------------------ | ---------------------------------- | -------- |
| The style follows the declared token             | none                               |          |
| No custom property moves it: a hardcoded value   | `styles/rendered-raw-value`        | warn     |
| It follows other custom properties, not this one | `styles/rendered-token-mismatch`   | warn     |
| It cannot be judged, with the reason             | `styles/rendered-unchecked`        | review   |
| A fixed value on a style the contract leaves out | `styles/rendered-undeclared-value` | review   |

**"No token can move it" and "the token is not there" are different facts.**
When the page has no custom property for the declared token, nothing could have
moved the style, so it is `rendered-unchecked`, never a hardcoded value. The
same holds for an element the config gives no selector for, and for a component
whose code or styles changed since it was observed.

The last row exists because a contract cannot declare every style; a height is
the common case. Values that carry no design decision are left out: zero,
`auto`, `none`, a percentage, transparent, a border that is not drawn, and
anything the element inherits or the browser gives it by default.

**A page that was not read is never a pass.** A navigation error, an error
status, a stylesheet of the page's own origin that did not load, a selector that matches nothing, and a missing or invalid snapshot each
put the reason under `skipped.rendered`. `verify` fails on that unless
`--allow-skipped` is given, and each component is also named by
`styles/rendered-unchecked`. `observe` itself exits 1 when any component could
not be read.

**Only judged bindings are scored.** They join Value Discipline's denominator
one by one. An unchecked binding is in neither half of the fraction, so a run
where every page failed has no score rather than 100/100.

### 6. A token the page uses is used

The token checks read source text for `var(--name)`, which a utility class
never writes. The CSS it became does, and the page has loaded it. `observe`
saves the custom properties that CSS reads for a real property, on any element
and in any state, directly or through one another, and `audit` counts a token
behind one as referenced.

A rule counts whether or not it matches an element on the page, the same
standard the text scan has. Asking for a match would call a hover style, or
the token of a variant the page does not draw, unused. For the same reason a
custom property counts whether or not the component is given it: one the
component declares on itself, or one only a dark rule declares, is used too. A
custom property that is only declared, or passed only to one nothing uses, does
not count. Neither does anything from a page that was not read or is out of
date. What the page's CSS reads is the whole page's, so an edit to any
contracted component's code or stylesheet makes every saved list out of date,
while each component's own styles stand until its own files change.

### 7. States and themes

Each page is read at rest, once more at a phone's width, then checked, disabled,
on hover, on keyboard focus and pressed, then all of it again in dark mode when `rendered.dark` is set.

- **Hover, focus and a press are forced through the browser's developer
  protocol**, on the elements the config names. No pointer moves and no handler
  runs, so a tooltip does not open over the thing being read. Only what the user
  could reach is put in the state: hover not where `pointer-events` is `none`,
  focus only on an element that can take it, with `:focus-within` on the ones
  around it. What is pressed is hovered too, as under a real pointer, and a
  value hover already shows is not reported again.
- **Checked and disabled are set on the element.** The protocol can force
  `:checked`, but not the attributes most libraries style: `aria-checked`,
  `data-state="checked"`, `data-disabled`. So a native control gets its own
  property, and it and any other control get those attributes, in the one
  synchronous step that reads the page and undoes it. Nothing is clicked and
  nothing on the page can react. A `<label>` stands for its control. Only an
  element that can be in the state is put in it: a native control, a widget
  role, or one that already carries such an attribute.
- **Every state but dark reads only the styles that changed**, so they cost little.
  A style that keeps its value is read again when other custom properties move
  it there than at rest: a hover rule can give the same color through another
  token. Dark mode reads every style again: a value typed in for dark can equal
  the light one.
- **Dark mode is asked for by the config**, because pages turn it on
  differently. The browser always says the reader prefers dark, and the
  attributes in `rendered.dark` are set on `<html>` for a page that hangs its
  theme on a class or a data attribute.

- **A contract states the value a stylesheet starts from**, and pages are read
  at 1280 pixels, where a breakpoint may have changed it. So a style that does
  not follow its token there passes when it does at 390 pixels, for a contract
  has no way to declare what a breakpoint does. A value typed into the
  breakpoint is still a hardcoded one, and is reported as
  `rendered-undeclared-value`. Only the styles that failed are looked up at that
  width, so what differs there alone is not reported.

What a contract declares has to hold in dark mode as it does at rest. In every
other state the page is judged against the variants the contract declares for
that state (`when: { "state": "hover" }`, on a `code: "none"` prop). A style
that changes there and is declared nowhere is reported only when it changes to
a hardcoded value. Following some other token is no finding, because the
contract never said which.

The same difference is reported once, not again in every state that shows it.
A state that could not be read is `rendered-unchecked`, and what the others
showed still stands; so is a style declared for a state no element the config
names can be in. So is one declared for checked or disabled on an element where
nothing changes in that state: a script may draw it with a class of its own,
and the page cannot tell that from a style nobody wrote.

A shadow is one property, `box-shadow`, read whole: a contract binds
`boxShadow` to one token, not to a color and four lengths. The value it is
changed to is a complete shadow, because `0 1px 2px` with a number swapped in
it can stop being valid. A list of shadows is reported without the layers that
draw nothing, which utility classes leave behind.

### 8. The limits

One page per component, two widths of it, and a state only a stylesheet makes: a
style a script sets on `mouseenter`, a class it adds to a checked control, or
one behind an open menu, is not seen.

## Alternatives considered

- **Map each utility class to a property.** It needs the utility framework's
  own resolver or a copy of it, covers one technology, and still cannot see the
  cascade.
- **Read the built CSS.** It covers preprocessors, but not which rules apply to
  which element, which is the question.
- **Compare the computed value with the token's value.** It passes a hardcoded
  value that equals the token, and fails a bound one over rounding or a color
  space.
- **An agent runs the browser from a printed plan**, as the design side does.
  That exists because only an agent can reach that tool. A browser can be
  driven from a command, so CI can run it.

## Consequences

- Utility classes, CSS-in-JS, preprocessors and the cascade are read by one
  mechanism, and no styling technology is named in the engine.
- It covers #142 and most of #161 once a project configures its pages.
- A page that loads a library's whole stylesheet uses every token that
  stylesheet does, as a scan of the file would. A stylesheet from another
  origin cannot be read, so it proves nothing.
- A project has to have a page that renders the component, and tokens that
  reach the browser as custom properties. Tokens compiled away to literals read
  as `rendered-unchecked`.
- The page gives lengths in pixels. A height of `100vh` is reported as the
  pixels it came to, because nothing in one reading tells the two apart.
- An exemption is called stale only when every configured page was read. One
  unread page is no evidence that the difference is gone.
- A snapshot can be old. The component's code file and the stylesheet its
  contract names are hashed, and so is every stylesheet the project configures
  and its tokens, so an edit to any of them is noticed and named. The engine
  cannot tell from a file which pages load it, so an edit to a shared one puts
  every page out of date: one more `observe` costs less than a wrong answer.
- A code file can be shared too, such as a list of utility classes. `observe`
  follows the imports of each component's code, through any number of files, and
  saves which project files it reached. An edit to one puts out of date the
  components that import it, and no others. An import of types alone is not
  followed, nor is a package's.
- A component with both a stylesheet and a page is checked by both. They answer
  different questions and can both report. What the stylesheet sets through a
  mixin or a variable is the page's alone to answer: until it is read,
  `styles/styling-unread` names those styles.

## Not covered yet

Several pages or variants per component; states besides those, such as
selected, indeterminate or a toggle that is on; themes other than dark; a typography token the page spells as separate
properties, which reads as unchecked.
