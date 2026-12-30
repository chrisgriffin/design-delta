# Figma's tokens without the desktop app

The refresh skill (`skills/design-delta-refresh/SKILL.md`, step 4) sends you here
for one case only: the tokens plan names `figma_get_variables` and
`figma_get_text_styles`, the session has neither, and it does have Figma's own
`use_figma`. Those two read through a plugin in the Figma desktop app;
`use_figma` reads the same file without it. Both calls below only read.

**Variables**, one target at a time: the call for the target's `fileKey`, with
`args` set to that target's `page` and `pageSize`:

```js
const args = { page: 1, pageSize: 100 }
const { variables } = figma
const collections = await variables.getLocalVariableCollectionsAsync()
const all = await variables.getLocalVariablesAsync()
const isAlias = value => value?.type === "VARIABLE_ALIAS"
// Mode names pair as ingest pairs them: "Dark" is "dark".
const fold = name =>
  String(name)
    .replace(/[-_\s]/g, "")
    .toLowerCase()

// What an alias comes to in the mode of this name, or in the target's default.
async function resolve(value, mode) {
  for (let hop = 0; isAlias(value) && hop < 10; hop++) {
    const target = await variables.getVariableByIdAsync(value.id)
    if (!target) return undefined
    const home = await variables.getVariableCollectionByIdAsync(
      target.variableCollectionId,
    )
    const same = home?.modes.find(m => fold(m.name) === fold(mode))?.modeId
    const [first] = Object.keys(target.valuesByMode)
    value = target.valuesByMode[same ?? home?.defaultModeId ?? first]
  }
  return isAlias(value) ? undefined : value
}

const from = (args.page - 1) * args.pageSize
const totalPages = Math.max(1, Math.ceil(all.length / args.pageSize))
const read = []
for (const v of all.slice(from, from + args.pageSize)) {
  const { modes } = collections.find(c => c.id === v.variableCollectionId)
  const resolvedValuesByMode = {}
  for (const { modeId, name } of modes)
    if (isAlias(v.valuesByMode[modeId]))
      resolvedValuesByMode[name] = {
        value: await resolve(v.valuesByMode[modeId], name),
      }
  read.push({
    id: v.id,
    key: v.key,
    name: v.name,
    resolvedType: v.resolvedType,
    variableCollectionId: v.variableCollectionId,
    valuesByMode: v.valuesByMode,
    resolvedValuesByMode,
  })
}
return {
  pagination: {
    currentPage: args.page,
    totalPages,
    hasNextPage: args.page < totalPages,
    totalItems: all.length,
  },
  data: {
    variables: read,
    variableCollections: collections.map(c => ({
      id: c.id,
      name: c.name,
      modes: c.modes,
      defaultModeId: c.defaultModeId,
    })),
  },
}
```

**Text styles**, one call a file:

```js
const styles = await figma.getLocalTextStylesAsync()
return {
  styles: styles.map(s => ({
    name: s.name,
    fontFamily: s.fontName.family,
    fontStyle: s.fontName.style,
    fontSize: s.fontSize,
    lineHeight: s.lineHeight,
    letterSpacing: s.letterSpacing,
    textCase: s.textCase,
    textDecoration: s.textDecoration,
  })),
}
```

- **Each target is one page**, saved whole at its own `outputPath`, as the
  answer came back: never join pages by hand. The answer says which page of
  how many it is, so the skill's step 6 can name a page not gathered. With
  page 1 saved, `gather --tokens` names a target for every other page.
- **A long answer is cut**, at about 20 KB. A page the session cannot pass
  through whole is not saved; skip that target and report it (step 5).
- **`resolvedValuesByMode` is not optional.** Without it `ingest` drops a
  variable whose alias goes through a library file to another alias there.
- **`key` is not optional.** `ingest` finds a library's variable by it. A color
  with its own opacity comes back as `{ color, opacity }`; leave it so,
  `ingest` works the pair out. If it says one half points at a variable no
  gathered file carries, add that library's file to `design.files`.
- **The envelope** is the skill's step 5's, at the target's `outputPath`: `tool` is the name
  the plan gives, because that is how `ingest` knows the shape, and
  `"providerVersion": "use_figma"` records how it was read. Then step 6.
