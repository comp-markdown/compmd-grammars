// The parts component lines and inline components share: a param list, and a fallback `[…]`.

import type { Element } from "@lezer/markdown";
import { type CelNode, parseCel } from "./cel-parse.ts";
import type { ElementContext } from "./context.ts";
import { interpolationsIn } from "./interpolation.ts";
import type { Scanned, Span } from "./params.ts";

/** A node of a parsed CEL expression as an element, its offsets from `base`. */
export function celElement(cx: ElementContext, node: CelNode, base: number): Element {
  const children = node.children.map((child) => celElement(cx, child, base));
  return cx.elt(node.type, base + node.from, base + node.to, children);
}

/**
 * What a span holds besides its parts: a quoted string's interpolations, or an expression's CEL nodes, parsed from
 * the text between its parentheses (which are its parts, `ParamExpressionMark`s).
 */
function spanContent(cx: ElementContext, span: Span, text: string, base: number): Element[] {
  if (span.type === "ParamString") return interpolationsIn(cx, text.slice(span.from, span.to), base + span.from);
  if (span.type !== "ParamExpression") return [];
  const from = span.from + 1;
  const to = span.parts?.length === 2 ? span.to - 1 : span.to;
  return parseCel(text.slice(from, to)).map((node) => celElement(cx, node, base + from));
}

/** A span as an element, with its parts and what it holds, in document order. */
function spanElement(cx: ElementContext, span: Span, text: string, base: number): Element {
  const parts = (span.parts ?? []).map((part) => spanElement(cx, part, text, base));
  const children = [...parts, ...spanContent(cx, span, text, base)].sort((a, b) => a.from - b.from);
  return cx.elt(span.type, base + span.from, base + span.to, children);
}

/** The spans of `scanned` (offsets into `text`) as elements, `text` starting at document position `base`. */
export function spanElements(cx: ElementContext, scanned: Scanned, text: string, base: number): Element[] {
  return scanned.spans.map((span) => spanElement(cx, span, text, base));
}

/** A `ParamList` element for the list `{…}` from `from` (offsets into `text`, which starts at `base`). */
export function paramListElement(cx: ElementContext, list: Scanned, text: string, from: number, base: number): Element {
  return cx.elt("ParamList", base + from, base + list.end, [
    cx.elt("ParamBrace", base + from, base + from + 1),
    ...spanElements(cx, list, text, base),
    cx.elt("ParamBrace", base + list.end - 1, base + list.end),
  ]);
}

/** A `ParamInvalid` element: a param list that isn't closed, from its `{` at `from` to `to` (offsets into `text`). */
export function invalidParamsElement(cx: ElementContext, from: number, to: number, base: number): Element {
  return cx.elt("ParamInvalid", base + from, base + to);
}

/** A `ComponentFallback` element for `[…]` from `from` to `to` (offsets into `text`), its inside parsed as inline Markdown. */
export function fallbackElement(cx: ElementContext, text: string, from: number, to: number, base: number): Element {
  return cx.elt("ComponentFallback", base + from, base + to, [
    cx.elt("ComponentFallbackMark", base + from, base + from + 1),
    ...cx.parser.parseInline(text.slice(from + 1, to - 1), base + from + 1),
    cx.elt("ComponentFallbackMark", base + to - 1, base + to),
  ]);
}
