// Writes `compmd.tmLanguage.json`, CompMD's TextMate grammar, from `grammar.js` and the syntax every grammar shares
// (`../syntax/`). The package is published on its own, so the grammar is committed, as tree-sitter's generated parsers
// are; `--check` fails when it is out of date.
//
//   node generate.js            write it
//   node generate.js --check    check it

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compmdGrammar } from "./grammar.js";

/** The committed grammar's file. */
export const GRAMMAR_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "compmd.tmLanguage.json");

/** The grammar as its file holds it. */
export const grammarText = () => `${JSON.stringify(compmdGrammar(), null, 2)}\n`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--check")) {
    const current = fs.existsSync(GRAMMAR_FILE) ? fs.readFileSync(GRAMMAR_FILE, "utf8") : "";
    if (current !== grammarText()) {
      console.error("compmd.tmLanguage.json is out of date: run `node generate.js`");
      process.exitCode = 1;
    }
  } else {
    fs.writeFileSync(GRAMMAR_FILE, grammarText());
  }
}
