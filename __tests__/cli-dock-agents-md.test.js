/**
 * cli-dock-agents-md.test.js — `design-delta dock` writes a design-delta
 * section into the consumer's `AGENTS.md` (#151), for agents that read that
 * file rather than `.claude/`.
 *
 * Real temp directories, the `cli-dock.test.js` convention.
 */

import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import {
  AGENTS_MD_END,
  AGENTS_MD_START,
  LINKED_SKILLS,
  renderAgentsMdSection,
  runDock,
} from "../src/cli/commands/dock.mjs"

const PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")

let root

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "design-delta-dock-agents-"))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function run(argv) {
  const out = []
  const io = {
    stdout: { write: chunk => out.push(chunk) },
    stderr: { write: () => {} },
  }
  const code = runDock(argv, { globalOpts: {}, io, root })
  return { code, out: out.join("") }
}

const agentsMd = () => join(root, "AGENTS.md")
const read = () => readFileSync(agentsMd(), "utf8")
const SECTION = renderAgentsMdSection()

describe("#151 dock writes a design-delta section into AGENTS.md", () => {
  it("creates AGENTS.md holding only the section when the project has none", () => {
    const { code, out } = run(["--json"])
    expect(code).toBe(0)
    expect(JSON.parse(out).agentsMd).toEqual({
      path: "AGENTS.md",
      action: "wrote",
    })
    expect(read()).toBe(SECTION)
  })

  it("appends the section to an AGENTS.md that has none, keeping what was there", () => {
    const before = "# Our agents\n\nUse tabs.\n"
    writeFileSync(agentsMd(), before)
    expect(run([]).code).toBe(0)
    expect(read()).toBe(`${before}\n${SECTION}`)
  })

  it("puts a blank line before the section when the file ends without a newline", () => {
    writeFileSync(agentsMd(), "# Our agents")
    run([])
    expect(read()).toBe(`# Our agents\n\n${SECTION}`)
  })

  it("fills an empty AGENTS.md with the section alone", () => {
    writeFileSync(agentsMd(), "")
    run([])
    expect(read()).toBe(SECTION)
  })

  it("appends in the file's own CRLF line endings", () => {
    writeFileSync(agentsMd(), "# Our agents\r\n")
    run([])
    expect(read()).toBe(`# Our agents\r\n\r\n${SECTION.replace(/\n/g, "\r\n")}`)
  })

  it("writes it at the project root whatever --dir names", () => {
    run(["--dir", "agent-config"])
    expect(read()).toBe(SECTION)
    expect(existsSync(join(root, "agent-config/AGENTS.md"))).toBe(false)
  })
})

describe("#151 a re-run replaces only the section", () => {
  const before = "# Our agents\r\n\r\nUse tabs.  \r\n\r\n"
  const after = "\r\n## Later notes\r\nno trailing newline"
  const old = `${AGENTS_MD_START}\r\nan older release's section\r\n${AGENTS_MD_END}\r\n`

  it("rewrites a stale section and leaves every byte around it as it was", () => {
    writeFileSync(agentsMd(), before + old + after)
    const { code, out } = run(["--json"])
    expect(code).toBe(0)
    expect(JSON.parse(out).agentsMd.action).toBe("wrote")
    const text = read()
    expect(text.startsWith(before)).toBe(true)
    expect(text.endsWith(after)).toBe(true)
    expect(text.slice(before.length, text.length - after.length)).toBe(
      SECTION.replace(/\n/g, "\r\n"),
    )
  })

  it("leaves a current section untouched and says so", () => {
    writeFileSync(agentsMd(), `top\n\n${SECTION}bottom\n`)
    const { out } = run(["--json"])
    expect(JSON.parse(out).agentsMd.action).toBe("up-to-date")
    expect(read()).toBe(`top\n\n${SECTION}bottom\n`)
  })

  it("is idempotent: a second run changes nothing", () => {
    writeFileSync(agentsMd(), before + old + after)
    run([])
    const once = read()
    expect(JSON.parse(run(["--json"]).out).agentsMd.action).toBe("up-to-date")
    expect(read()).toBe(once)
  })

  it("replaces a section that ends the file with no newline after it", () => {
    writeFileSync(agentsMd(), `top\n${AGENTS_MD_START}\nold\n${AGENTS_MD_END}`)
    run([])
    expect(read()).toBe(`top\n${SECTION}`)
  })

  it("leaves a file with a start marker and no end untouched, exit 1", () => {
    const broken = `top\n${AGENTS_MD_START}\nhalf a section\n`
    writeFileSync(agentsMd(), broken)
    const { code, out } = run([])
    expect(code).toBe(1)
    expect(out).toContain("BROKE  AGENTS.md")
    expect(read()).toBe(broken)
  })
})

describe("#151 a marker counts only as a line of its own", () => {
  const note = `Keep your notes above \`${AGENTS_MD_START}\`; never edit inside it.\n`

  it("keeps prose that quotes the start marker above a section byte for byte", () => {
    const old = `${AGENTS_MD_START}\nold\n${AGENTS_MD_END}\n`
    writeFileSync(agentsMd(), `# Ours\n${note}\n${old}tail\n`)
    expect(run([]).code).toBe(0)
    expect(read()).toBe(`# Ours\n${note}\n${SECTION}tail\n`)
  })

  it("appends the section to a file that only quotes the start marker, then stays current", () => {
    writeFileSync(agentsMd(), note)
    const { code, out } = run(["--json"])
    expect(code).toBe(0)
    expect(JSON.parse(out).agentsMd.action).toBe("wrote")
    expect(read()).toBe(`${note}\n${SECTION}`)
    expect(JSON.parse(run(["--json"]).out).agentsMd.action).toBe("up-to-date")
  })

  it("does not end a section at an end marker quoted mid-line", () => {
    const quoted = `${AGENTS_MD_START}\nsee \`${AGENTS_MD_END}\` below\n`
    writeFileSync(agentsMd(), quoted)
    const { code, out } = run(["--json"])
    expect(code).toBe(1)
    expect(JSON.parse(out).agentsMd.action).toBe("broken")
    expect(read()).toBe(quoted)
  })

  it("reads markers on CRLF lines and with surrounding spaces", () => {
    writeFileSync(
      agentsMd(),
      `top\r\n  ${AGENTS_MD_START} \r\nold\r\n${AGENTS_MD_END}  \r\nbottom\r\n`,
    )
    run([])
    expect(read()).toBe(`top\r\n${SECTION.replace(/\n/g, "\r\n")}bottom\r\n`)
  })
})

describe("#151 dock --check and the AGENTS.md section", () => {
  const check = () => {
    const { code, out } = run(["--check", "--json"])
    return { code, agentsMd: JSON.parse(out).agentsMd }
  }

  it("exits 0 right after dock", () => {
    run([])
    expect(check()).toEqual({
      code: 0,
      agentsMd: { path: "AGENTS.md", action: "up-to-date" },
    })
  })

  it("exits 1 when AGENTS.md is missing", () => {
    run([])
    rmSync(agentsMd())
    expect(check()).toEqual({
      code: 1,
      agentsMd: { path: "AGENTS.md", action: "missing" },
    })
  })

  it("exits 1 when AGENTS.md has no section, and writes nothing", () => {
    run([])
    writeFileSync(agentsMd(), "# Our agents\n")
    expect(check()).toEqual({
      code: 1,
      agentsMd: { path: "AGENTS.md", action: "missing" },
    })
    expect(read()).toBe("# Our agents\n")
  })

  it("exits 1 when the section is stale, and writes nothing", () => {
    run([])
    const stale = read().replace("verify --json", "verify")
    writeFileSync(agentsMd(), stale)
    expect(check()).toEqual({
      code: 1,
      agentsMd: { path: "AGENTS.md", action: "stale" },
    })
    expect(read()).toBe(stale)
  })

  it("reads a section whose line endings a checkout turned to CRLF as current", () => {
    run([])
    writeFileSync(agentsMd(), read().replace(/\n/g, "\r\n"))
    expect(check().code).toBe(0)
  })

  it("reports a start marker with no end as broken, exit 1, and says how to fix it", () => {
    const broken = `${AGENTS_MD_START}\nhalf a section\n`
    writeFileSync(agentsMd(), broken)
    expect(check()).toEqual({
      code: 1,
      agentsMd: { path: "AGENTS.md", action: "broken" },
    })
    const { out } = run(["--check"])
    expect(out).toContain("BROKE  AGENTS.md")
    expect(out).toContain("add the end marker")
    expect(read()).toBe(broken)
  })

  it("does not tell a broken-only check to re-run dock", () => {
    run([])
    writeFileSync(agentsMd(), `${AGENTS_MD_START}\nhalf a section\n`)
    const { code, out } = run(["--check"])
    expect(code).toBe(1)
    expect(out).toContain("BROKE  AGENTS.md")
    expect(out).not.toContain("STALE or MISS")
    expect(out).not.toContain("npx design-delta dock")
    expect(out.endsWith("and re-run.\n")).toBe(true)
  })

  it("still gives the re-run advice when another file drifts beside a broken section", () => {
    writeFileSync(agentsMd(), `${AGENTS_MD_START}\nhalf a section\n`)
    const { out } = run(["--check"])
    expect(out).toContain("BROKE  AGENTS.md")
    expect(out).toContain("STALE or MISS: run `npx design-delta dock`")
  })

  it("names AGENTS.md in the human output", () => {
    const { code, out } = run(["--check"])
    expect(code).toBe(1)
    expect(out).toContain("MISS   AGENTS.md")
  })
})

describe("#151 the section is generic", () => {
  it("points only at skills this package ships", () => {
    const paths = [
      ...SECTION.matchAll(/node_modules\/design-delta\/(\S+?)`/g),
    ].map(m => m[1])
    expect(paths).toEqual(
      ["design-delta", ...LINKED_SKILLS].map(name => `skills/${name}/SKILL.md`),
    )
    for (const path of paths) {
      expect(existsSync(join(PACKAGE_ROOT, path))).toBe(true)
    }
  })

  it("names no file but the package's skills and design-delta.json", () => {
    const files = SECTION.replace(
      /node_modules\/design-delta\/\S+?`/g,
      "`",
    ).match(/[\w./-]+\.(?:json|md|mjs|js|tsx?|css)\b/g)
    expect(new Set(files)).toEqual(new Set(["design-delta.json"]))
  })

  it("runs only design-delta commands", () => {
    const commands = SECTION.match(/npx \S+/g)
    expect(new Set(commands)).toEqual(new Set(["npx design-delta"]))
  })
})
