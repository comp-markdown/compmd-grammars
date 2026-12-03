# CompMD's grammars

The grammars editors read [CompMD](https://compmd.dev) with, and what they share, so every editor reads the same text
the same way ([the design](https://github.com/comp-markdown/compmd/blob/main/docs/editor-support.md)).

| Folder | What it holds |
|---|---|
| [`syntax/`](syntax) | What the grammars share: the syntax's pieces as regular expressions (`patterns.js`), the token names with each grammar's name for them (`tokens.json`) and where other languages are injected (`injections.json`) |
| [`tree-sitter/`](tree-sitter) | `tree-sitter-compmd`: the tree-sitter grammar, for Neovim, Helix, Zed and Emacs |
| [`lezer/`](lezer) | `@compmd/lezer`: the Lezer grammar, an `@lezer/markdown` extension for CodeMirror; its copy of `syntax/` (`src/syntax.ts`) is generated |
| [`textmate/`](textmate) | `@compmd/textmate`: the TextMate grammar, for VS Code and Shiki, on VS Code's Markdown grammar; `compmd.tmLanguage.json` is generated from `syntax/` |
| [`tests/`](tests) | The test set the grammars share: documents with each span's token (`cases/`), and every document of the spec and its conformance set, which must parse |


## Tests

```sh
pnpm install
pnpm --dir tree-sitter test             # the grammars' own tests
pnpm --dir tree-sitter run build:wasm
pnpm --dir lezer test                   # the Lezer grammar's, and its copy of syntax/ is current
pnpm --dir lezer build
pnpm --dir textmate test                # the TextMate grammar is current (`pnpm --dir textmate run generate` writes it)
pnpm --dir tests test                   # the shared test set, on tree-sitter, Lezer and TextMate
pnpm --dir tests run parse <compmd>     # the spec's examples and the conformance set of a comp-markdown/compmd checkout
```

CI runs them all, with comp-markdown/compmd at the release [`tests/compmd-version`](tests/compmd-version) names. `parse`
also checks that the grammars mark the same lines as malformed component lines. A change to `syntax/` is followed by
`pnpm --dir lezer run generate` and `pnpm --dir textmate run generate`.

`tests/cases/cel-catalog.json` is written from the processor's catalog of the expression syntax (`compmd::syntax`, in
comp-markdown/compmd: `cargo test -p compmd --test grammar_cases -- --ignored`): each literal form is one token of its
kind in every grammar, and each example parses. CEL's literals and operators are `syntax/patterns.js`' `cel`, which
the three grammars read.

## Releases

One tag, `v<version>`, releases the grammars at one version: `tree-sitter-compmd` on npm and crates.io (the three
tree-sitter grammars, `compmd`, `compmd-inline` and `cel`, with their queries and bindings), and `@compmd/lezer` and
`@compmd/textmate` on npm (`@compmd/textmate` from 0.3.0). The version is written in `tree-sitter/package.json`,
`tree-sitter/Cargo.toml`, `tree-sitter/tree-sitter.json`, `lezer/package.json` and `textmate/package.json`, in one
commit with the parsers generated again (`pnpm --dir tree-sitter run generate`: their metadata carries the version);
the release workflow ([`release.yml`](.github/workflows/release.yml)) fails when one differs from the tag. A change to
`syntax/` moves them all.

`tree-sitter-compmd`'s npm package holds a prebuilt Node binding for macOS, Linux and Windows, on x64 and arm64
(`pnpm --dir tree-sitter run build:prebuild`, prebuildify with N-API), which it loads without compiling: npm no longer
runs an install script unless the user allows it. It holds the three grammars' WebAssembly builds too
(`compmd/tree-sitter-compmd.wasm`, `compmd-inline/tree-sitter-compmd_inline.wasm`, `cel/tree-sitter-cel.wasm`), for
`web-tree-sitter`.

The workflow runs CI's checks, builds the prebuilds on a runner per platform, packs the npm packages and stages them on npm with trusted publishing, for the maintainer to
approve on npmjs.com; then the crate waits in the environment `crates-io` for the maintainer's approval on GitHub, and
is published with crates.io's trusted publishing. No token is stored. Started by hand on a branch
(`gh workflow run release.yml --ref <branch>`), it is a dry run: the same checks and packing, nothing published.

Before the first release, the maintainer:

1. creates the packages, from a checkout of `comp-markdown/compmd`: `cargo make release-placeholders tree-sitter-compmd @compmd/lezer @compmd/textmate` publishes a `0.0.0` placeholder of each, sets the npm packages' trusted publishers to this repository's `release.yml` (staging only), and says how to set the crate's on crates.io;
2. creates the environment `crates-io` in this repository's settings, with the maintainer as its required reviewer;
3. pushes the tag within 2 days, before the new trusted publishers expire, and deprecates the npm placeholders and yanks the crate's once the first versions are out.

## License

[Apache License 2.0](LICENSE), from the grammars' releases after 0.2.0; 0.2.0 and earlier are under MIT, as they were published. The tree-sitter scanners and grammars build on tree-sitter-markdown (MIT); [tree-sitter/THIRD-PARTY-NOTICES.md](tree-sitter/THIRD-PARTY-NOTICES.md) has its notice. Contributions come in under the Apache License 2.0, each commit signed off with the [Developer Certificate of Origin](https://developercertificate.org/): [CompMD's `CONTRIBUTING.md`](https://github.com/comp-markdown/compmd/blob/main/CONTRIBUTING.md#the-licence-and-signing-off) says how.
