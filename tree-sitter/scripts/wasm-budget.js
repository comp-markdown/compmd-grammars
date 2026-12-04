// Compiles each tree-sitter grammar to WebAssembly as Zed's extension builder does, with the clang it is given, and
// fails if one needs more memory than the budget. Zed's extension registry builds with an older wasi-sdk (clang 19),
// which needs far more memory than newer ones for a large lexer: a grammar over the budget can't be listed there.
//
//   node scripts/wasm-budget.js <clang> <budget in MB>
//
// The peak memory is read from /usr/bin/time (GNU's `-f %M` on Linux, BSD's `-l` on macOS).

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The grammars, by folder, and the name each one's language function has. */
const grammars = { compmd: "compmd", "compmd-inline": "compmd_inline", cel: "cel" };

/** Zed's extension builder's command for one grammar (`extension_builder.rs`, `compile_grammar`). */
function clangArguments(folder, name, output) {
  const src = path.join(root, folder, "src");
  const scanner = path.join(src, "scanner.c");
  return [
    "-fPIC",
    "-shared",
    "-Os",
    `-Wl,--export=tree_sitter_${name}`,
    "-o",
    output,
    "-I",
    src,
    path.join(src, "parser.c"),
    ...(fs.existsSync(scanner) ? [scanner] : []),
  ];
}

/** Runs clang under /usr/bin/time and returns its peak memory in MB. */
function peakMegabytes(clang, args) {
  const macos = os.platform() === "darwin";
  const timeArgs = macos ? ["-l"] : ["-f", "%M"];
  const run = spawnSync("/usr/bin/time", [...timeArgs, clang, ...args], { encoding: "utf8" });
  if (run.error) {
    throw run.error;
  }
  if (run.status !== 0) {
    throw new Error(`clang failed (${run.status ?? run.signal}):\n${run.stderr}`);
  }
  if (macos) {
    const bytes = Number(/(\d+)\s+maximum resident set size/.exec(run.stderr)?.[1]);
    return bytes / 1024 / 1024;
  }
  const kilobytes = Number(run.stderr.trim().split("\n").at(-1));
  return kilobytes / 1024;
}

const [clang, budgetArgument] = process.argv.slice(2);
const budget = Number(budgetArgument);
if (!clang || !(budget > 0)) {
  console.error("usage: node scripts/wasm-budget.js <clang> <budget in MB>");
  process.exit(2);
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "wasm-budget-"));
let over = false;
for (const [folder, name] of Object.entries(grammars)) {
  const peak = peakMegabytes(clang, clangArguments(folder, name, path.join(scratch, `${name}.wasm`)));
  const fits = peak <= budget;
  over ||= !fits;
  console.log(`${fits ? "✓" : "✗"} ${folder}: ${Math.round(peak)} MB (budget ${budget} MB)`);
}
fs.rmSync(scratch, { recursive: true });
process.exit(over ? 1 : 0);
