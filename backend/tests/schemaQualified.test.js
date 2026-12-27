import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { dirname, join, relative } from "node:path"

// Guards the production outage of 2026-11-18.
//
// The app used to reach its tables through search_path, pinned with the
// `options` connection parameter. Render connects over Neon's pooled endpoint
// (PgBouncer, transaction mode), which rejects that parameter outright:
//
//   unsupported startup parameter in options: search_path
//
// Every query failed at connect time in production while passing locally. The
// fix was to name the schema in the SQL. This test fails if an unqualified table 
// name creeps back in, because the symptom appears only against a pooled connection,
// i.e., only in production.

const here = dirname(fileURLToPath(import.meta.url))
const ROOT = join(here, "..")

// Discovered rather than listed. This was `["server.js", "validate.js"]`, which
// covered every file that held SQL at the time — so moving the queries into
// models/ would have left the guard passing while scanning nothing that
// mattered. A list has to be updated by whoever adds the next file, and the
// cost of forgetting is an outage that only reproduces in production.
const SKIP = new Set(["node_modules", "tests", "migrations", "scripts", ".git"])

function sourceFiles(dir = ROOT) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        if (SKIP.has(entry.name)) return []
        const full = join(dir, entry.name)
        if (entry.isDirectory()) return sourceFiles(full)
        return entry.name.endsWith(".js") ? [relative(ROOT, full)] : []
    })
}

const FILES = sourceFiles()

// Captures the identifier after a clause that introduces a table.
//
// `UPDATE` is followed by a negative lookahead for `SET`, because
// `INSERT ... ON CONFLICT DO UPDATE SET` names no table at all — the target is
// the one the INSERT already named. Without the lookahead this reads "SET" as
// an unqualified table and fails every upsert in the codebase.
const TABLE_REF = /\b(?:FROM|INTO|JOIN|UPDATE(?!\s+SET\b))\s+([A-Za-z_$][\w.${}]*)/g

// The two ways a model names its table: a `const TABLE = "..."` module
// constant, and a `table: "..."` key in a crud.js factory call. Both are
// matched here, because when the models moved onto the factories the first
// pattern alone matched two files and this guard nearly went vacuous — the
// exact failure its own comments warn about.
const TABLE_CONST = /(?:const\s+([A-Z_]*TABLE)\s*=|\btable:)\s*"([^"]+)"/g

// Comments are prose, and prose contains sentences like "build an UPDATE from
// validated values" that read as SQL to the pattern above. Strip them first.
function stripComments(source) {
    return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")
}

test("the scan actually found the files that hold SQL", () => {
    // A discovered list can silently become empty — a renamed directory, a
    // broadened SKIP — and an empty list makes every assertion below vacuous.
    assert.ok(FILES.length >= 4, `only found ${FILES.length} source files`)
    for (const expected of ["server.js", "validate.js", join("models", "profile.js")]) {
        assert.ok(FILES.includes(expected), `${expected} was not scanned`)
    }
})

test("every table reference in app SQL names its schema", () => {
    for (const file of FILES) {
        const source = stripComments(readFileSync(join(ROOT, file), "utf8"))
        for (const [match, identifier] of source.matchAll(TABLE_REF)) {
            // `UPDATE ${table}` in buildUpdate is a placeholder; the value
            // comes from the caller, which this same scan checks in server.js.
            if (identifier.startsWith("${")) continue
            assert.ok(
                identifier.startsWith("portfolio."),
                `${file}: "${match}" is not schema-qualified. Unqualified names ` +
                "resolve through search_path, which the pooled connection cannot set."
            )
        }
    }
})

test("buildUpdateStatement is called with a qualified table name", () => {
    for (const file of FILES) {
        const source = readFileSync(join(ROOT, file), "utf8")
        for (const [, arg] of source.matchAll(/buildUpdateStatement\(\s*"([^"]+)"/g)) {
            assert.ok(
                arg.startsWith("portfolio."),
                `${file}: buildUpdateStatement("${arg}") is not qualified`
            )
        }
    }
})

test("every table name a model interpolates into SQL is qualified", () => {
    // The scan above skips `FROM ${TABLE}` because it cannot see the value, and
    // the models reach their tables exactly that way — so without this, moving
    // the SQL out of server.js would have made an unqualified table name
    // invisible to every test here.
    let checked = 0
    for (const file of FILES) {
        const source = stripComments(readFileSync(join(ROOT, file), "utf8"))
        for (const [, name, value] of source.matchAll(TABLE_CONST)) {
            checked++
            assert.ok(
                value.startsWith("portfolio."),
                `${file}: ${name ?? "table"} = "${value}" is not schema-qualified`
            )
        }
    }
    assert.ok(checked >= 4, `expected to check several table constants, saw ${checked}`)
})
