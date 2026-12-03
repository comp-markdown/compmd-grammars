import { classHighlighter, highlightTree, tagHighlighter, tags as t } from "@lezer/highlight";
import { describe, expect, it } from "vitest";
import { CEL_TOP, celParser } from "./cel-parser.ts";
import { nodes } from "./test/parse.ts";

/** Each node of `text`'s tree from `celParser`, as `Name: text`, in document order. */
function celNodes(text: string): string[] {
  const found: string[] = [];
  celParser.parse(text).iterate({ enter: (node) => void found.push(`${node.name}: ${text.slice(node.from, node.to)}`) });
  return found;
}

/** CodeMirror's class for each tag, and `function` for a function's name, which it doesn't tell apart. */
const highlighters = [classHighlighter, tagHighlighter([{ tag: t.function(t.variableName), class: "function" }])];

/** Each highlighted range of `text`, as `text: classes`. */
function highlighted(text: string): string[] {
  const found: string[] = [];
  highlightTree(celParser.parse(text), highlighters, (from, to, classes) => found.push(`${text.slice(from, to)}: ${classes}`));
  return found;
}

describe("celParser", () => {
  it("gives the expression's tree under its top node", () => {
    expect(celNodes("md.doc.n + 1")).toEqual([
      `${CEL_TOP}: md.doc.n + 1`,
      "CelBinary: md.doc.n + 1",
      "CelMember: md.doc.n",
      "CelMember: md.doc",
      "CelVariable: md",
      "CelPunctuation: .",
      "CelField: doc",
      "CelPunctuation: .",
      "CelField: n",
      "CelArithmeticOperator: +",
      "CelNumber: 1",
    ]);
  });

  it("covers the whole text, white space around the expression included", () => {
    expect(celParser.parse("  a  ").length).toBe(5);
  });

  it("makes CelInvalid Lezer's error node", () => {
    const errors: string[] = [];
    celParser.parse("a +").iterate({ enter: (node) => void (node.type.isError && errors.push(node.name)) });
    expect(errors).toEqual(["CelInvalid"]);
  });

  it("reads the optional selection, index and entries", () => {
    const text = `md.doc.?author.orValue("") + [1][?0].orValue(0) + {?"a": x.?y} + [?z]`;
    const found = celNodes(text);
    expect(found.filter((line) => line.startsWith("CelInvalid"))).toEqual([]);
    expect(found).toEqual(
      expect.arrayContaining([
        "CelMember: md.doc.?author",
        "CelIndex: [1][?0]",
        'CelOptionalEntry: ?"a": x.?y',
        "CelOptionalEntry: ?z",
      ]),
    );
  });

  it("reads `||` with its pipes escaped, as a table's cell writes it", () => {
    expect(celNodes("a \\|\\| b")).toEqual([`${CEL_TOP}: a \\|\\| b`, "CelBinary: a \\|\\| b", "CelVariable: a", "CelLogicOperator: \\|\\|", "CelVariable: b"]);
  });

  it("parses only the ranges it is given, the tree starting at the first", () => {
    const tree = celParser.parse("xx(a)", [], [{ from: 2, to: 5 }]);
    expect(tree.length).toBe(3);
    expect(tree.topNode.firstChild?.name).toBe("CelParenthesized");
  });

  it("highlights names, functions, literals and operators", () => {
    expect(highlighted('size(md.doc.tags) > 2 && "a" in md.doc.tags')).toEqual([
      "size: tok-variableName function",
      "(: tok-punctuation",
      "md: tok-variableName",
      ".: tok-punctuation",
      "doc: tok-propertyName",
      ".: tok-punctuation",
      "tags: tok-propertyName",
      "): tok-punctuation",
      ">: tok-operator",
      "2: tok-number",
      "&&: tok-operator",
      '"a": tok-string',
      "in: tok-keyword",
      "md: tok-variableName",
      ".: tok-punctuation",
      "doc: tok-propertyName",
      ".: tok-punctuation",
      "tags: tok-propertyName",
    ]);
  });
});

describe("an expression param", () => {
  it("holds its expression's nodes between its parentheses, which are the param's own", () => {
    const found = nodes(":: chart{rows=(md.data.x)}\n");
    expect(found).toEqual(
      expect.arrayContaining([
        "ParamExpression: (md.data.x)",
        "ParamExpressionMark: (",
        "CelMember: md.data.x",
        "CelVariable: md",
        "CelField: x",
        "ParamExpressionMark: )",
      ]),
    );
    expect(found.filter((line) => line.startsWith("CelParen")), "the parentheses aren't CEL's").toEqual([]);
  });

  it("marks what is wrong inside it", () => {
    expect(nodes(":: if{when=(a ? b)}\n")).toEqual(expect.arrayContaining(["CelConditional: a ? b", "CelInvalid: "]));
  });
});
