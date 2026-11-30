// A Lezer parser for a text that is one CEL expression, as a formula is: the expression parser's nodes as a tree, with
// the grammar's highlighting.

import {
  type Input,
  NodeSet,
  NodeType,
  Parser,
  type PartialParse,
  Tree,
  type TreeFragment,
} from "@lezer/common";
import { type CelNode, parseCel } from "./cel-parse.ts";
import { compmdHighlighting } from "./highlighting.ts";
import { CEL_NODES, type CelNodeName } from "./nodes.ts";

/** The top node of a tree from {@link celParser}. */
export const CEL_TOP = "CelText";

/** Each node's type ID: the top node's is 0. */
const ids = new Map<CelNodeName, number>(CEL_NODES.map((name, index) => [name, index + 1]));
const nodeSet = new NodeSet([
  NodeType.define({ id: 0, name: CEL_TOP, top: true }),
  ...CEL_NODES.map((name) => NodeType.define({ id: ids.get(name)!, name, error: name === "CelInvalid" })),
]).extend(compmdHighlighting);

function subtree(node: CelNode): Tree {
  return new Tree(
    nodeSet.types[ids.get(node.type)!]!,
    node.children.map(subtree),
    node.children.map((child) => child.from - node.from),
    node.to - node.from,
  );
}

/** `text`'s tree: a `CelText` holding the expression's nodes. */
function celTree(text: string): Tree {
  const nodes = parseCel(text);
  return new Tree(
    nodeSet.types[0]!,
    nodes.map(subtree),
    nodes.map((node) => node.from),
    text.length,
  );
}

class CelParser extends Parser {
  createParse(input: Input, _fragments: readonly TreeFragment[], ranges: readonly { from: number; to: number }[]): PartialParse {
    const from = ranges[0]!.from;
    const to = ranges.at(-1)!.to;
    return {
      parsedPos: from,
      stoppedAt: null,
      stopAt() {},
      advance: () => celTree(input.read(from, to)),
    };
  }
}

/**
 * A Lezer parser for a text that is one CEL expression in CompMD's profile (spec §8.2): a formula, not a document. It
 * never fails: what is wrong or missing is a `CelInvalid` node, Lezer's error node. Its nodes carry the grammar's
 * highlighting, so CodeMirror's `Language` can use it as it is.
 *
 * @example
 * import { Language, defineLanguageFacet } from "@codemirror/language";
 * import { celParser } from "@compmd/lezer";
 *
 * const cel = new Language(defineLanguageFacet(), celParser);
 */
export const celParser: Parser = new CelParser();
