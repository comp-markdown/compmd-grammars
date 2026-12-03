// A CEL expression (cel-spec, "Syntax"; CompMD's profile, spec §8.2) parsed into nodes: precedence climbing over the
// tokens, recovering from errors so an expression being typed always gives a tree. What is wrong or missing is a
// `CelInvalid` node, empty where something is missing.

import { type Token, tokenize } from "./cel-tokens.ts";
import type { CelNodeName } from "./nodes.ts";

/** A node of a parsed expression, as offsets into its text. */
export interface CelNode {
  readonly type: CelNodeName;
  readonly from: number;
  readonly to: number;
  readonly children: readonly CelNode[];
}

/** `||` in a table's cell, its pipes escaped (`syntax/patterns.js`). */
const ESCAPED_OR = "\\|\\|";

/** The binary operators by precedence, lowest first (`?:` is below them all). */
const BINARY_LEVELS: readonly (readonly string[])[] = [
  ["||", ESCAPED_OR],
  ["&&"],
  ["<", "<=", ">=", ">", "==", "!=", "in"],
  ["+", "-"],
  ["*", "/", "%"],
];

/** The node of each operator's token. */
function operatorNode(text: string): CelNodeName {
  if (text === "in") return "CelIn";
  if (["||", ESCAPED_OR, "&&", "!"].includes(text)) return "CelLogicOperator";
  if (["<", "<=", ">=", ">", "==", "!="].includes(text)) return "CelCompareOperator";
  return "CelArithmeticOperator";
}

const BRACKETS: Readonly<Record<string, CelNodeName>> = {
  "(": "CelParen",
  ")": "CelParen",
  "[": "CelBracket",
  "]": "CelBracket",
  "{": "CelBrace",
  "}": "CelBrace",
};

const LITERAL_NAMES: Readonly<Record<string, CelNodeName>> = { true: "CelBool", false: "CelBool", null: "CelNull" };

/** Tokens an expression never starts at, other than operators: closers, separators and `in`. */
const NEVER_START = new Set([")", "]", "}", ",", ":", "?", "in"]);

function node(type: CelNodeName, from: number, to: number, children: readonly CelNode[] = []): CelNode {
  return { type, from, to, children };
}

class ExpressionParser {
  private next = 0;

  constructor(
    private readonly text: string,
    private readonly tokens: readonly Token[],
  ) {}

  /** The whole text: an expression, then each thing after it that doesn't belong, marked. */
  parse(): CelNode[] {
    const nodes = [this.expression()];
    while (this.peek()) {
      const token = this.peek()!;
      if (this.startsExpression(token)) {
        nodes.push(node("CelInvalid", token.from, token.from), this.expression());
      } else {
        this.next++;
        nodes.push(node("CelInvalid", token.from, token.to, [this.tokenNode(token)]));
      }
    }
    return nodes;
  }

  private peek(): Token | undefined {
    return this.tokens[this.next];
  }

  private textOf(token: Token | undefined): string | undefined {
    return token && this.text.slice(token.from, token.to);
  }

  private at(text: string): boolean {
    return this.textOf(this.peek()) === text;
  }

  /** Where a missing token would be: after the last one taken. */
  private here(): number {
    return this.tokens[this.next - 1]?.to ?? 0;
  }

  private startsExpression(token: Token): boolean {
    const text = this.textOf(token)!;
    if (token.type === "Operator") return text === "!" || text === "-";
    return !NEVER_START.has(text);
  }

  /** The node of a token standing alone: punctuation, an operator, a literal, or what isn't a token. */
  private tokenNode(token: Token): CelNode {
    const text = this.textOf(token)!;
    switch (token.type) {
      case "Operator":
        return node(operatorNode(text), token.from, token.to);
      case "Punctuation":
        return node(BRACKETS[text] ?? "CelPunctuation", token.from, token.to);
      case "Number":
        return node("CelNumber", token.from, token.to);
      case "String":
      case "Bytes":
        return this.literal(token);
      case "Name":
        return node(text === "in" ? "CelIn" : (LITERAL_NAMES[text] ?? "CelVariable"), token.from, token.to);
      case "Unknown":
        return node("CelInvalid", token.from, token.to);
    }
  }

  /** A string or bytes literal; one missing its closing quote is followed by an empty `CelInvalid`. */
  private literal(token: Token): CelNode {
    const type = token.type === "Bytes" ? "CelBytes" : "CelString";
    if (!token.open) return node(type, token.from, token.to);
    return node(type, token.from, token.to, [node("CelInvalid", token.to, token.to)]);
  }

  /** The token `text`, taken, or an empty `CelInvalid` where it should be. */
  private expect(text: string): CelNode {
    if (!this.at(text)) return node("CelInvalid", this.here(), this.here());
    return this.tokenNode(this.tokens[this.next++]!);
  }

  /** `a ? b : c`, right to left. */
  private expression(): CelNode {
    const condition = this.binary(0);
    if (!this.at("?")) return condition;
    const question = this.expect("?");
    const then = this.binary(0);
    const colon = this.expect(":");
    const otherwise = this.expression();
    return node("CelConditional", condition.from, otherwise.to, [condition, question, then, colon, otherwise]);
  }

  private binary(level: number): CelNode {
    if (level === BINARY_LEVELS.length) return this.unary();
    let left = this.binary(level + 1);
    while (BINARY_LEVELS[level]!.some((operator) => this.at(operator))) {
      const operator = this.tokenNode(this.tokens[this.next++]!);
      const right = this.binary(level + 1);
      left = node("CelBinary", left.from, right.to, [left, operator, right]);
    }
    return left;
  }

  private unary(): CelNode {
    if (!this.at("!") && !this.at("-")) return this.member();
    const operator = this.tokenNode(this.tokens[this.next++]!);
    const operand = this.unary();
    return node("CelUnary", operator.from, operand.to, [operator, operand]);
  }

  /** The `?` right after the token just taken, as `.?` and `[?` write it, taken; none otherwise. */
  private optionalMark(): CelNode[] {
    const mark = this.peek();
    if (!this.at("?") || mark!.from !== this.here()) return [];
    return [this.expect("?")];
  }

  /**
   * A primary followed by its fields, calls and indexes: `md.doc.tags[0]`, `name.startsWith("A")`, and the optional
   * ones, `md.doc.?author` and `tags[?0]` (spec §8.2).
   */
  private member(): CelNode {
    let target = this.primary();
    for (;;) {
      if (this.at(".")) {
        const dot = [this.expect("."), ...this.optionalMark()];
        const name = this.peek()?.type === "Name" ? this.tokens[this.next++]! : undefined;
        if (name && dot.length === 1 && this.at("(")) {
          const call = [target, ...dot, node("CelFunction", name.from, name.to), this.arguments()];
          target = node("CelCall", target.from, call.at(-1)!.to, call);
        } else {
          const end = dot.at(-1)!.to;
          const field = name ? node("CelField", name.from, name.to) : node("CelInvalid", end, end);
          target = node("CelMember", target.from, field.to, [target, ...dot, field]);
        }
      } else if (this.at("[")) {
        const open = [this.expect("["), ...this.optionalMark()];
        const index = this.expression();
        const close = this.expect("]");
        target = node("CelIndex", target.from, close.to, [target, ...open, index, close]);
      } else {
        return target;
      }
    }
  }

  private primary(): CelNode {
    const token = this.peek();
    if (!token || !this.startsExpression(token)) return node("CelInvalid", this.here(), this.here());
    if (token.type === "Name" && LITERAL_NAMES[this.textOf(token)!] === undefined) return this.nameOrCall();
    if (this.at(".")) return this.nameOrCall();
    if (this.at("(")) return this.parenthesized();
    if (this.at("[")) return this.list("[", "]", "CelList", () => this.optionalEntry(() => this.expression()));
    if (this.at("{")) return this.list("{", "}", "CelMap", () => this.optionalEntry(() => this.mapEntry()));
    this.next++;
    return this.tokenNode(token);
  }

  /** A variable, `.name` from the root, or a function call `size(x)`. */
  private nameOrCall(): CelNode {
    const dot = this.at(".") ? [this.expect(".")] : [];
    const name = this.peek()?.type === "Name" ? this.tokens[this.next++]! : undefined;
    if (!name) {
      const from = dot[0]?.from ?? this.here();
      return node("CelInvalid", from, this.here(), dot);
    }
    const from = dot[0]?.from ?? name.from;
    if (!this.at("(")) return node("CelVariable", from, name.to, dot);
    const call = [...dot, node("CelFunction", name.from, name.to), this.arguments()];
    return node("CelCall", from, call.at(-1)!.to, call);
  }

  private arguments(): CelNode {
    return this.list("(", ")", "CelArguments", () => this.expression());
  }

  private parenthesized(): CelNode {
    const open = this.expect("(");
    const inner = this.expression();
    const close = this.expect(")");
    return node("CelParenthesized", open.from, close.to, [open, inner, close]);
  }

  /** `open item, item, … close`, a trailing comma allowed. */
  private list(open: string, close: string, type: CelNodeName, item: () => CelNode): CelNode {
    const children = [this.expect(open)];
    while (this.peek() && !this.at(close)) {
      children.push(item());
      if (!this.at(",")) break;
      children.push(this.expect(","));
    }
    children.push(this.expect(close));
    return node(type, children[0]!.from, children.at(-1)!.to, children);
  }

  /** A list's or a map's entry, or an optional one, `?x`, left out when it is none (spec §8.2). */
  private optionalEntry(entry: () => CelNode): CelNode {
    if (!this.at("?")) return entry();
    const mark = this.expect("?");
    const inner = entry();
    return node("CelOptionalEntry", mark.from, inner.to, [mark, inner]);
  }

  private mapEntry(): CelNode {
    const key = this.expression();
    const colon = this.expect(":");
    const value = this.expression();
    return node("CelMapEntry", key.from, value.to, [key, colon, value]);
  }
}

/**
 * `text`, a CEL expression, as the nodes of its tree, in order: the expression, then anything after it that doesn't
 * belong, marked `CelInvalid`. Never throws: what is wrong or missing is a `CelInvalid` node.
 *
 * @example
 * parseCel("1 + 2"); // [CelBinary(CelNumber, CelArithmeticOperator, CelNumber)]
 */
export function parseCel(text: string): CelNode[] {
  return new ExpressionParser(text, tokenize(text)).parse();
}
