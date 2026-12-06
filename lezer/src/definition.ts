// A component definition (spec §7.2), a function definition (§7.9) and a signature fence (§7.1): a fenced code
// block whose info string is `compmd` with a `component=` or a `function=` attribute. Its info string is read in the
// param syntax, the defined name as a name; its signature is the lines before the first `---` line. A component
// definition's body, after it, is CompMD again, parsed by the same parser; a function's is one CEL expression. Any
// other fence stays @lezer/markdown's.

import type { BlockContext, Element, Line } from "@lezer/markdown";
import { parseCel } from "./cel-parse.ts";
import { celElement, paramListElement, spanElements } from "./component-parts.ts";
import { scanParamBody, scanParamList, type Scanned, type Span } from "./params.ts";

/** A fence's opening line: its fence, then `compmd` and the rest of the info string. */
const OPENING = /^(`{3,}|~{3,})([ \t]*)compmd(?=[ \t]|$)/;
const LANGUAGE = "compmd";

/** What a definition fence defines, by its attribute's key, and the nodes it becomes. */
interface DefinitionKind {
  readonly key: string;
  readonly node: string;
  readonly name: string;
  readonly body: string;
}

const COMPONENT: DefinitionKind = { key: "component", node: "ComponentDefinition", name: "ComponentName", body: "DefinitionBody" };
const FUNCTION: DefinitionKind = { key: "function", node: "FunctionDefinition", name: "FunctionName", body: "FunctionBody" };

/** A part of the info string after its language: attributes, or a param list `{…}` from `from`. */
interface InfoPart {
  readonly list: boolean;
  readonly from: number;
  readonly scanned: Scanned;
}

/** A content line: where its text starts and ends, its text, and whether it is the document's line as it is. */
interface ContentLine {
  readonly from: number;
  readonly to: number;
  readonly text: string;
  readonly whole: boolean;
}

/** The info string's attributes and param lists from `from`, until text that is neither. */
function scanInfo(text: string, from: number): InfoPart[] {
  const parts: InfoPart[] = [];
  let at = from;
  for (;;) {
    while (text[at] === " " || text[at] === "\t") at++;
    const list = text[at] === "{";
    const scanned = list ? scanParamList(text, at) : scanParamBody(text, at, "{");
    if (!scanned || scanned.end === at) return parts;
    parts.push({ list, from: at, scanned });
    at = scanned.end;
  }
}

/** Whether `span` is the value of a `kind.key` attribute, among `spans`. */
function isDefinedName(kind: DefinitionKind, text: string, spans: readonly Span[], index: number): boolean {
  const key = spans[index - 2];
  return spans[index]!.type === "ParamBare" && key?.type === "ParamKey" && text.slice(key.from, key.to) === kind.key;
}

/** What the info string defines: a component, a function, or nothing. */
function definedKind(text: string, parts: readonly InfoPart[]): DefinitionKind | undefined {
  const names = (kind: DefinitionKind) =>
    parts.some((part) => !part.list && part.scanned.spans.some((_, i) => isDefinedName(kind, text, part.scanned.spans, i)));
  return [COMPONENT, FUNCTION].find(names);
}

/** The info string's elements, `text` starting at document position `base`; the defined name is `kind.name`. */
function infoElements(cx: BlockContext, kind: DefinitionKind, text: string, parts: readonly InfoPart[], base: number): Element[] {
  return parts.flatMap(({ list, from, scanned }) => {
    if (list) return [paramListElement(cx, scanned, text, from, base)];
    const elements = spanElements(cx, scanned, text, base);
    return elements.map((element, i) =>
      isDefinedName(kind, text, scanned.spans, i) ? cx.elt(kind.name, element.from, element.to) : element,
    );
  });
}

/** Whether `line` closes a fence opened by `fence`: the same character, at least as many, then only white space. */
function closes(line: Line, fence: string): boolean {
  const run = /^(`+|~+)[ \t]*$/.exec(line.text.slice(line.pos));
  return line.indent < line.baseIndent + 4 && !!run && run[1]![0] === fence[0] && run[1]!.length >= fence.length;
}

/** What a body's text holds, from `from`: CompMD parsed again for a component, CEL for a function. */
function bodyContent(cx: BlockContext, kind: DefinitionKind, text: string, from: number): Element[] {
  if (kind === FUNCTION) return parseCel(text).map((node) => celElement(cx, node, from));
  return [cx.elt(cx.parser.parse(text), from)];
}

/** The signature's lines as one element. */
function signatureElement(cx: BlockContext, lines: readonly ContentLine[]): Element[] {
  if (lines.length === 0) return [];
  return [cx.elt("DefinitionSignature", lines[0]!.from, lines[lines.length - 1]!.to)];
}

/** The body's lines as one element, its content parsed when its lines are the document's as they are. */
function bodyElement(cx: BlockContext, kind: DefinitionKind, lines: readonly ContentLine[]): Element[] {
  if (lines.length === 0) return [];
  const from = lines[0]!.from;
  const to = lines[lines.length - 1]!.to;
  const whole = lines.every((line) => line.whole);
  const children = whole ? bodyContent(cx, kind, lines.map((line) => line.text).join("\n"), from) : [];
  return [cx.elt(kind.body, from, to, children)];
}

/** The block parser: a definition or a signature fence, to its closing fence or the end of its container. */
export function parseDefinition(cx: BlockContext, line: Line): boolean {
  if (line.indent >= line.baseIndent + 4) return false;
  const text = line.text.slice(line.pos);
  const opening = OPENING.exec(text);
  if (!opening) return false;
  const fence = opening[1]!;
  const languageFrom = opening[0].length - LANGUAGE.length;
  if (fence[0] === "`" && text.includes("`", fence.length)) return false;
  const parts = scanInfo(text, opening[0].length);
  const kind = definedKind(text, parts);
  if (!kind) return false;

  const start = cx.lineStart + line.pos;
  const opened = [
    cx.elt("CodeMark", start, start + fence.length),
    cx.elt("CodeInfo", start + languageFrom, start + opening[0].length),
    cx.elt("DefinitionInfo", start + opening[0].length, start + text.trimEnd().length, infoElements(cx, kind, text, parts, start)),
  ];
  const signature: ContentLine[] = [];
  const body: ContentLine[] = [];
  let separator: Element | undefined;
  let closing: Element | undefined;
  let end = start + text.trimEnd().length;
  while (cx.nextLine()) {
    if (closes(line, fence)) {
      const from = cx.lineStart + line.pos;
      end = from + line.text.slice(line.pos).trimEnd().length;
      closing = cx.elt("CodeMark", from, end);
      cx.nextLine();
      break;
    }
    const content = {
      from: cx.lineStart + line.basePos,
      to: cx.lineStart + line.text.length,
      text: line.text.slice(line.basePos),
      whole: line.basePos === 0,
    };
    if (!separator && content.text.trimEnd() === "---") separator = cx.elt("DefinitionSeparator", content.from, content.from + 3);
    else (separator ? body : signature).push(content);
  }
  if (!closing) {
    const last = separator ? body : signature;
    while (last.length && last[last.length - 1]!.text.trim() === "") last.pop();
    end = last[last.length - 1]?.to ?? separator?.to ?? end;
  }
  const children = [
    ...opened,
    ...signatureElement(cx, signature),
    ...(separator ? [separator] : []),
    ...bodyElement(cx, kind, body),
    ...(closing ? [closing] : []),
  ];
  cx.addElement(cx.elt(kind.node, start, end, children));
  return true;
}
