import { describe, expect, it } from "vitest";
import { tokenize } from "./cel-tokens.ts";

/** `text`'s tokens, as `Type: text`, with `(open)` after a literal missing its closing quote. */
const tokens = (text: string) =>
  tokenize(text).map((token) => `${token.type}: ${text.slice(token.from, token.to)}${token.open ? " (open)" : ""}`);

describe("tokenize", () => {
  it("gives names, punctuation and operators, skipping white space", () => {
    expect(tokens("md.doc.price  *\t2")).toEqual([
      "Name: md",
      "Punctuation: .",
      "Name: doc",
      "Punctuation: .",
      "Name: price",
      "Operator: *",
      "Number: 2",
    ]);
  });

  it("reads each form of number", () => {
    expect(tokens("1 0x1F 3u 0xAu 1.5 .5 1e3 2.5E-2")).toEqual([
      "Number: 1",
      "Number: 0x1F",
      "Number: 3u",
      "Number: 0xAu",
      "Number: 1.5",
      "Number: .5",
      "Number: 1e3",
      "Number: 2.5E-2",
    ]);
  });

  it("reads each form of string and bytes literal", () => {
    expect(tokens(`"a\\"b" 'c' """d"e""" '''f''' r"\\d" R'x' b"g" rb'h' BR"i"`)).toEqual([
      'String: "a\\"b"',
      "String: 'c'",
      'String: """d"e"""',
      "String: '''f'''",
      'String: r"\\d"',
      "String: R'x'",
      'Bytes: b"g"',
      "Bytes: rb'h'",
      'Bytes: BR"i"',
    ]);
  });

  it("ends a raw string at its quote, a backslash not escaping it", () => {
    expect(tokens(`r"a\\" + 1`)).toEqual(['String: r"a\\"', "Operator: +", "Number: 1"]);
  });

  it("marks a literal missing its closing quote, a single-quoted one ending at a line break", () => {
    expect(tokens(`"abc`)).toEqual(['String: "abc (open)']);
    expect(tokens(`'a\nb`)).toEqual(["String: 'a (open)", "Name: b"]);
    expect(tokens(`"""a\nb`)).toEqual(['String: """a\nb (open)']);
  });

  it("reads every operator, the longest first", () => {
    expect(tokens("|| && == != <= >= < > + - * / % !")).toEqual(
      ["||", "&&", "==", "!=", "<=", ">=", "<", ">", "+", "-", "*", "/", "%", "!"].map((op) => `Operator: ${op}`),
    );
  });

  it("keeps a name that starts like a prefix a name", () => {
    expect(tokens("br rate b")).toEqual(["Name: br", "Name: rate", "Name: b"]);
  });

  it("makes a character that starts no token one of its own", () => {
    expect(tokens("a = b | c")).toEqual(["Name: a", "Unknown: =", "Name: b", "Unknown: |", "Name: c"]);
  });
});
