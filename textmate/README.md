# @compmd/textmate

CompMD's TextMate grammar, `compmd.tmLanguage.json`, for VS Code and [Shiki](https://shiki.style): VS Code's Markdown
grammar with [CompMD](https://compmd.dev)'s syntax ([spec](https://compmd.dev/spec/) v1) added. Its scope is
`text.html.markdown.compmd`, so what reads Markdown's scopes (themes, extensions) reads it too.

```ts
import { createHighlighter } from "shiki";
import compmd from "@compmd/textmate/compmd.tmLanguage.json" with { type: "json" };

const highlighter = await createHighlighter({
  themes: ["github-light"],
  langs: ["markdown", "yaml", "toml", "json", { ...compmd, name: "compmd", embeddedLangs: ["markdown", "yaml", "toml", "json"] }],
});
```

## What it colours

| Construct | Scope | Spec |
|---|---|---|
| A component line's marker and its form's sign: `:::`, `::`, `/`, `+`, `#`, an inline component's `:` | `punctuation.definition.component.compmd` | §3 |
| A component's name, used, closed or defined | `entity.name.tag.compmd` | §3, §7 |
| A slot's name | `entity.name.label.slot.compmd` | §4.2 |
| A fallback's brackets, with code spans and brackets inside kept whole | `punctuation.section.fallback.compmd` | §3.2 |
| Params: the braces, keys and flags, breakpoints, `.class`, `#id`, `=`, quoted values and their escapes, bare values | `punctuation.section.params.compmd`, `entity.other.attribute-name…compmd`, `string…compmd`, … | §3.1, §5 |
| An expression's parentheses; the CEL inside as `source.cel`: strings, numbers, constants, operators, calls | `punctuation.section.expression.compmd` | §8.2 |
| A JSON value, by the JSON grammar | `meta.embedded.json` | §3.1 |
| Interpolation, in text and quoted params | `punctuation.section.interpolation.compmd`, `variable.other.interpolation.compmd` | §8.1 |
| Wiki links, always | `markup.underline.link.wiki.compmd`, `string.other.link.wiki.compmd` | §2.3 |
| Inline math by Pandoc's rule | `markup.math.compmd` | §2.3 |
| The frontmatter's `md` key, in YAML and in TOML (`+++`) | `keyword.other.md.compmd` | §2.1 |
| Component definitions and signature fences: the info string's params, the signature as YAML, the `---` line, the body as CompMD | `meta.definition.compmd`, `punctuation.separator.definition.compmd` | §7.1, §7.2 |
| A ```` ```compmd ```` example's text, as CompMD again, and its info string's params | `meta.example.compmd` | §7.8 |

Each scope is its token's in [`syntax/tokens.json`](../syntax/tokens.json), so a component's name is the same colour
group as in tree-sitter's and Lezer's editors, and as the language server's semantic tokens.

CompMD's syntax comes in as injections into Markdown's text, so it is found in a list, a quote or a heading, and never in
code, a raw block or an embedded language.

## What it shares with CompMD's other grammars

It lives in [`compmd-grammars`](../README.md), beside the tree-sitter and Lezer grammars, and reads the same text the
same way: `generate.js` builds it from the syntax's pieces (`syntax/patterns.js`) and the tokens' scopes
(`syntax/tokens.json`), and the shared test set (`tests/textmate.js`) tokenizes its documents as VS Code does
(`vscode-textmate` with Oniguruma) and checks each span's scope.

## Limits

A TextMate grammar reads a line at a time, so it colours less than a parser; where it can't tell, it colours less,
never wrongly, and the language server's semantic tokens fill in.

- **A container's closer** is matched by its name, not by its opener: an unmatched closer is coloured as one.
- **A param list, a string, an expression or a fallback** ends at its line's end: one continued on the next line isn't
  coloured there, and a broken one damages only its line.
- **A line starting with `::` that matches no form** isn't marked.
- **CEL** is coloured by its tokens, not parsed; a CEL comment isn't recognised.
- **Display math** (`$$` lines) is left to Markdown's grammar.
- **A definition's body inside a list item or a block quote** is coloured, but its closing fence is found by any fence.

## Development

From the repository's root (`pnpm install` there):

```sh
pnpm --dir textmate run generate    # compmd.tmLanguage.json, after a change to syntax/ or grammar.js
pnpm --dir textmate test            # it is current
pnpm --dir tests test               # the shared test set, on it too
```

The package isn't published yet: its release with the others' (the tag's workflow) comes next.

## License

Apache License 2.0.
