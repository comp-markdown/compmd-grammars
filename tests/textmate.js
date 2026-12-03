// The shared test set, on the TextMate grammar: each case's document is tokenized as VS Code tokenizes it
// (`vscode-textmate` with Oniguruma, on VS Code's Markdown grammar and the languages it embeds), and each span it names
// must be whole tokens, each with its token's scope (syntax/tokens.json). The committed grammar must be what
// `textmate/generate.js` writes.
//
//   node textmate.js

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import oniguruma from "vscode-oniguruma";
import textmate from "vscode-textmate";
import { GRAMMAR_FILE, grammarText } from "../textmate/generate.js";
import { SCOPE } from "../textmate/grammar.js";
import { readCases, spansOf } from "./cases.js";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const { tokens } = JSON.parse(fs.readFileSync(path.join(root, "syntax", "tokens.json"), "utf8"));

/** The grammars the Markdown grammar and ours embed, by their scope: VS Code has them built in. */
const EMBEDDED = { "text.html.markdown": "markdown", "source.yaml": "yaml", "source.toml": "toml", "source.json": "json", "text.html.basic": "html" };

const failures = [];
if (fs.readFileSync(GRAMMAR_FILE, "utf8") !== grammarText()) failures.push("textmate/compmd.tmLanguage.json is out of date: run `node generate.js` there");

const wasm = fs.readFileSync(require.resolve("vscode-oniguruma/release/onig.wasm"));
await oniguruma.loadWASM(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
const registry = new textmate.Registry({
  onigLib: Promise.resolve({ createOnigScanner: (sources) => new oniguruma.OnigScanner(sources), createOnigString: (text) => new oniguruma.OnigString(text) }),
  loadGrammar: async (scopeName) => {
    if (scopeName === SCOPE) return textmate.parseRawGrammar(fs.readFileSync(GRAMMAR_FILE, "utf8"), GRAMMAR_FILE);
    const file = EMBEDDED[scopeName] && require.resolve(`tm-grammars/grammars/${EMBEDDED[scopeName]}.json`);
    return file ? textmate.parseRawGrammar(fs.readFileSync(file, "utf8"), file) : null;
  },
});
const grammar = await registry.loadGrammar(SCOPE);

/** A document's tokens, each with where it starts and ends in the document (UTF-16 indexes) and its scopes. */
function tokenize(document) {
  const found = [];
  let state = textmate.INITIAL;
  let offset = 0;
  for (const line of document.split("\n")) {
    const result = grammar.tokenizeLine(line, state);
    for (const token of result.tokens) {
      found.push({ start: offset + token.startIndex, end: offset + Math.min(token.endIndex, line.length), scopes: token.scopes });
    }
    state = result.ruleStack;
    offset += line.length + 1;
  }
  return found;
}

let checked = 0;
for (const testCase of readCases()) {
  const found = tokenize(testCase.document);
  for (const span of spansOf(testCase)) {
    const wanted = tokens[span.token]?.scope;
    if (wanted === undefined) {
      failures.push(`${testCase.name}: no token ${span.token} in syntax/tokens.json`);
      continue;
    }
    checked++;
    const inside = found.filter((token) => token.start < span.end && token.end > span.start);
    const whole = inside.length > 0 && inside[0].start === span.start && inside.at(-1).end === span.end;
    const scoped = inside.every((token) => token.scopes.includes(wanted));
    if (!whole || !scoped) {
      const seen = inside.map((token) => `${JSON.stringify(testCase.document.slice(token.start, token.end))} ${token.scopes.at(-1)}`).join(", ");
      failures.push(`${testCase.name}: ${JSON.stringify(span.text)} is not ${wanted} (${span.token}); its tokens: ${seen}`);
    }
  }
}

/** Text where CompMD's syntax is only text, which no CompMD scope may colour: code, and a word's colon. */
const NOT_COMPMD = [
  ["in a code span", "Write `:badge[x]{tone=info}` and `{{md.doc.title}}`.\n"],
  ["in a fenced code block", "```js\n::: card {title=\"x\"}\nconst a = \":badge[x]\";\n```\n"],
  ["in an indented code block", "Text.\n\n    ::: card\n    :badge[x]\n"],
  ["after a letter", "A url:path[0] or a time 10:30[x] isn't a component.\n"],
];
for (const [what, document] of NOT_COMPMD) {
  checked++;
  const coloured = tokenize(document).filter((token) => token.scopes.some((scope) => scope.endsWith(".compmd") && scope !== SCOPE));
  if (coloured.length > 0) failures.push(`${what}: ${coloured.map((token) => JSON.stringify(document.slice(token.start, token.end))).join(", ")} coloured as CompMD`);
}

for (const failure of failures) console.error(`✗ ${failure}`);
console.log(`TextMate: ${checked - failures.length} of ${checked} spans as their tokens say${failures.length ? `; ${failures.length} failures` : ""}`);
process.exitCode = failures.length ? 1 : 0;
