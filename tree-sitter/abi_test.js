// The parsers are generated at ABI 14, which every editor's tree-sitter loads: an Emacs linked with tree-sitter
// 0.22 to 0.24, as Debian 13's Emacs 30 is, refuses ABI 15.
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const ABI = 14;

for (const grammar of ["compmd", "compmd-inline", "cel"]) {
  test(`${grammar}'s parser is generated at ABI ${ABI}`, () => {
    const parser = readFileSync(new URL(`${grammar}/src/parser.c`, import.meta.url), "utf8");
    const version = parser.match(/^#define LANGUAGE_VERSION (\d+)$/m)?.[1];
    assert.equal(Number(version), ABI, `${grammar}/src/parser.c is at ABI ${version}`);
  });
}
