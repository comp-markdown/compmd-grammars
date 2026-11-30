import { describe, expect, it } from "vitest";
import { type CelNode, parseCel } from "./cel-parse.ts";

/** A node as `Type(children)`, a leaf as `Type"text"`; the `Cel` prefix is left out. An empty node is `Type""`. */
function show(text: string, node: CelNode): string {
  const type = node.type.slice(3);
  if (node.children.length === 0) return `${type}"${text.slice(node.from, node.to)}"`;
  return `${type}(${node.children.map((child) => show(text, child)).join(" ")})`;
}

/** `text`'s parse, each top node shown. */
const tree = (text: string) => parseCel(text).map((node) => show(text, node));

describe("parseCel", () => {
  it("parses a member path", () => {
    expect(tree("md.doc.price")).toEqual([
      'Member(Member(Variable"md" Punctuation"." Field"doc") Punctuation"." Field"price")',
    ]);
  });

  it("parses a variable from the root", () => {
    expect(tree(".x")).toEqual(['Variable(Punctuation".")']);
  });

  it("parses a function call and a call on a receiver", () => {
    expect(tree("size(x)")).toEqual(['Call(Function"size" Arguments(Paren"(" Variable"x" Paren")"))']);
    expect(tree("md.daysBetween(a, b)")).toEqual([
      'Call(Variable"md" Punctuation"." Function"daysBetween" Arguments(Paren"(" Variable"a" Punctuation"," Variable"b" Paren")"))',
    ]);
  });

  it("parses each literal", () => {
    expect(tree('[1, 2.5, 3u, "s", b"x", true, false, null]')).toEqual([
      'List(Bracket"[" Number"1" Punctuation"," Number"2.5" Punctuation"," Number"3u" Punctuation"," String""s"" Punctuation"," Bytes"b"x"" Punctuation"," Bool"true" Punctuation"," Bool"false" Punctuation"," Null"null" Bracket"]")',
    ]);
  });

  it("parses a map, a trailing comma allowed", () => {
    expect(tree('{"a": 1,}')).toEqual([
      'Map(Brace"{" MapEntry(String""a"" Punctuation":" Number"1") Punctuation"," Brace"}")',
    ]);
  });

  it("parses an index and parentheses", () => {
    expect(tree("tags[0]")).toEqual(['Index(Variable"tags" Bracket"[" Number"0" Bracket"]")']);
    expect(tree("(a)")).toEqual(['Parenthesized(Paren"(" Variable"a" Paren")")']);
  });

  it("parses unary operators, repeated", () => {
    expect(tree("!!a")).toEqual(['Unary(LogicOperator"!" Unary(LogicOperator"!" Variable"a"))']);
    expect(tree("-1")).toEqual(['Unary(ArithmeticOperator"-" Number"1")']);
  });

  it("parses `in` as a relation", () => {
    expect(tree('"a" in tags')).toEqual(['Binary(String""a"" In"in" Variable"tags")']);
  });

  it("binds multiplication tighter than addition, and addition tighter than a comparison", () => {
    expect(tree("a + b * c < d")).toEqual([
      'Binary(Binary(Variable"a" ArithmeticOperator"+" Binary(Variable"b" ArithmeticOperator"*" Variable"c")) CompareOperator"<" Variable"d")',
    ]);
  });

  it("binds && tighter than ||, and both left to right", () => {
    expect(tree("a || b && c || d")).toEqual([
      'Binary(Binary(Variable"a" LogicOperator"||" Binary(Variable"b" LogicOperator"&&" Variable"c")) LogicOperator"||" Variable"d")',
    ]);
  });

  it("binds a unary operator tighter than a binary one, and a member tighter than both", () => {
    expect(tree("-a.b * 2")).toEqual([
      'Binary(Unary(ArithmeticOperator"-" Member(Variable"a" Punctuation"." Field"b")) ArithmeticOperator"*" Number"2")',
    ]);
  });

  it("parses the conditional lowest, right to left", () => {
    expect(tree("a ? b : c ? d : e")).toEqual([
      'Conditional(Variable"a" Punctuation"?" Variable"b" Punctuation":" Conditional(Variable"c" Punctuation"?" Variable"d" Punctuation":" Variable"e"))',
    ]);
    expect(tree("a || b ? 1 : 2")).toEqual([
      'Conditional(Binary(Variable"a" LogicOperator"||" Variable"b") Punctuation"?" Number"1" Punctuation":" Number"2")',
    ]);
  });

  it("parses the days-to-read formula", () => {
    expect(tree("double(md.daysBetween(md.doc.started, md.doc.finished)) / 7.0")).toHaveLength(1);
  });

  describe("an unfinished or wrong expression", () => {
    it("gives an empty text an empty CelInvalid", () => {
      expect(tree("")).toEqual(['Invalid""']);
    });

    it("marks a missing operand", () => {
      expect(tree("a +")).toEqual(['Binary(Variable"a" ArithmeticOperator"+" Invalid"")']);
      expect(tree("* 2")).toEqual(['Binary(Invalid"" ArithmeticOperator"*" Number"2")']);
    });

    it("marks a missing field after a dot", () => {
      expect(tree("md.")).toEqual(['Member(Variable"md" Punctuation"." Invalid"")']);
      expect(tree(".")).toEqual(['Invalid(Punctuation".")']);
    });

    it("marks a missing closer", () => {
      expect(tree("size(a")).toEqual(['Call(Function"size" Arguments(Paren"(" Variable"a" Invalid""))']);
      expect(tree("[1,")).toEqual(['List(Bracket"[" Number"1" Punctuation"," Invalid"")']);
      expect(tree("(a")).toEqual(['Parenthesized(Paren"(" Variable"a" Invalid"")']);
      expect(tree("a[0")).toEqual(['Index(Variable"a" Bracket"[" Number"0" Invalid"")']);
    });

    it("marks a conditional missing its colon", () => {
      expect(tree("a ? b")).toEqual(['Conditional(Variable"a" Punctuation"?" Variable"b" Invalid"" Invalid"")']);
    });

    it("marks a map entry missing its value", () => {
      expect(tree("{a:}")).toEqual(['Map(Brace"{" MapEntry(Variable"a" Punctuation":" Invalid"") Brace"}")']);
    });

    it("marks a string missing its closing quote", () => {
      expect(tree('"abc')).toEqual(['String(Invalid"")']);
    });

    it("marks what follows a whole expression, still parsing an expression there", () => {
      expect(tree("a b")).toEqual(['Variable"a"', 'Invalid""', 'Variable"b"']);
      expect(tree("a)")).toEqual(['Variable"a"', 'Invalid(Paren")")']);
      expect(tree("in")).toEqual(['Binary(Invalid"" In"in" Invalid"")']);
    });

    it("marks a character that starts no token", () => {
      expect(tree("a = b")).toEqual(['Variable"a"', 'Invalid""', 'Invalid"="', 'Invalid""', 'Variable"b"']);
    });
  });
});
