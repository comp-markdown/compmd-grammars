// CEL's tokens (cel-spec, "Syntax"), for the expression parser: names, numbers, strings and bytes in each of their
// forms, operators and punctuation. A character that starts no token is a token of its own, `Unknown`. Names, numbers
// and operators are the forms every grammar shares (`syntax/patterns.js`); a quoted literal is scanned here, so one
// still missing its closing quote, as it is while it is typed, is a literal too.

import { PATTERNS } from "./syntax.ts";

/** The kind of a token. */
export type TokenType = "Name" | "Number" | "String" | "Bytes" | "Operator" | "Punctuation" | "Unknown";

/** One token, as offsets into the scanned text. A string or bytes literal missing its closing quote is `open`. */
export interface Token {
  readonly type: TokenType;
  readonly from: number;
  readonly to: number;
  readonly open?: true;
}

const NAME = new RegExp(PATTERNS.identifier, "y");
const NUMBER = new RegExp(PATTERNS.cel.number, "y");
const OPERATOR = new RegExp(PATTERNS.cel.operator, "y");
const PUNCTUATION = /[()[\]{},:?.]/y;
const SPACE = /[ \t\n\r\f]+/y;
/** A string's or bytes literal's prefix: `r` (raw) and `b` (bytes), in either order and case. */
const PREFIX = /(?:[rR][bB]?|[bB][rR]?)?(?='|")/y;

function matchAt(pattern: RegExp, text: string, at: number): number | undefined {
  pattern.lastIndex = at;
  return pattern.test(text) ? pattern.lastIndex : undefined;
}

/**
 * The end of a quoted literal whose quote starts at `at`, and whether it was closed. A single-quoted one ends at a
 * line break; a raw one has no escapes.
 */
function quotedEnd(text: string, at: number, raw: boolean): { readonly end: number; readonly closed: boolean } {
  const triple = text.startsWith(text[at]!.repeat(3), at);
  const quote = triple ? text.slice(at, at + 3) : text[at]!;
  for (let pos = at + quote.length; pos < text.length; pos++) {
    if (!raw && text[pos] === "\\") pos++;
    else if (text.startsWith(quote, pos)) return { end: pos + quote.length, closed: true };
    else if (!triple && text[pos] === "\n") return { end: pos, closed: false };
  }
  return { end: text.length, closed: false };
}

/**
 * A string or bytes literal at `at`, in any of CEL's forms (quoted, triple-quoted, raw, bytes), with its prefix, or
 * `undefined` when there is none.
 *
 * @example
 * literalAt(`r'''a)'''`, 0); // { type: "String", from: 0, to: 9 }
 */
export function literalAt(text: string, at: number): Token | undefined {
  const quoteAt = matchAt(PREFIX, text, at);
  if (quoteAt === undefined) return undefined;
  const prefix = text.slice(at, quoteAt).toLowerCase();
  const { end, closed } = quotedEnd(text, quoteAt, prefix.includes("r"));
  const type = prefix.includes("b") ? "Bytes" : "String";
  return closed ? { type, from: at, to: end } : { type, from: at, to: end, open: true };
}

function tokenAt(text: string, at: number): Token {
  const literal = literalAt(text, at);
  if (literal) return literal;
  for (const [type, pattern] of [
    ["Name", NAME],
    ["Number", NUMBER],
    ["Operator", OPERATOR],
    ["Punctuation", PUNCTUATION],
  ] as const) {
    const end = matchAt(pattern, text, at);
    if (end !== undefined) return { type, from: at, to: end };
  }
  return { type: "Unknown", from: at, to: at + 1 };
}

/**
 * The tokens of `text`, a CEL expression, skipping white space.
 *
 * @example
 * tokenize("md.doc.price * 2"); // Name, Punctuation, Name, Punctuation, Name, Operator, Number
 */
export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let at = matchAt(SPACE, text, 0) ?? 0;
  while (at < text.length) {
    const token = tokenAt(text, at);
    tokens.push(token);
    at = matchAt(SPACE, text, token.to) ?? token.to;
  }
  return tokens;
}
