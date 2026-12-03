// CEL, the Common Expression Language (https://github.com/google/cel-spec/blob/master/doc/langdef.md), as CompMD's
// expressions use it (spec §8.2): the CompMD grammars inject it into a param's `(…)`. It parses all of CEL's syntax;
// which functions and macros CompMD's profile allows is the processor's to check, not a grammar's.

/// <reference types="tree-sitter-cli/dsl" />

import patterns from "../../syntax/patterns.js";

const PREC = {
  conditional: 1,
  or: 2,
  and: 3,
  relation: 4,
  additive: 5,
  multiplicative: 6,
  unary: 7,
  member: 8,
};

const commaSeparated = (rule) => optional(seq(rule, repeat(seq(",", rule)), optional(",")));

export default grammar({
  name: "cel",

  extras: ($) => [/\s/, $.comment],

  word: ($) => $.identifier,

  rules: {
    source: ($) => $._expression,

    _expression: ($) =>
      choice(
        $.conditional_expression,
        $.binary_expression,
        $.unary_expression,
        $.member_expression,
        $.call_expression,
        $.index_expression,
        $.parenthesized_expression,
        $.list,
        $.map,
        $.identifier,
        $.number,
        $.string,
        $.bytes,
        $.true,
        $.false,
        $.null,
      ),

    conditional_expression: ($) =>
      prec.right(
        PREC.conditional,
        seq(
          field("condition", $._expression),
          "?",
          field("consequence", $._expression),
          ":",
          field("alternative", $._expression),
        ),
      ),

    binary_expression: ($) =>
      choice(
        ...[
          ["||", PREC.or],
          ["&&", PREC.and],
          ["==", PREC.relation],
          ["!=", PREC.relation],
          ["<", PREC.relation],
          ["<=", PREC.relation],
          [">", PREC.relation],
          [">=", PREC.relation],
          ["in", PREC.relation],
          ["+", PREC.additive],
          ["-", PREC.additive],
          ["*", PREC.multiplicative],
          ["/", PREC.multiplicative],
          ["%", PREC.multiplicative],
          // `||` in a table's cell, where its pipes are escaped (`syntax/patterns.js`).
          [alias(token(new RegExp(patterns.cel.escapedOr)), "||"), PREC.or],
        ].map(([operator, precedence]) =>
          prec.left(
            precedence,
            seq(field("left", $._expression), field("operator", operator), field("right", $._expression)),
          ),
        ),
      ),

    unary_expression: ($) =>
      prec(PREC.unary, seq(field("operator", choice("!", "-")), field("operand", $._expression))),

    // `a.b`, and `a.?b`, the field as an optional (spec §8.2).
    member_expression: ($) =>
      prec(PREC.member, seq(field("object", $._expression), choice(".", ".?"), field("member", $.identifier))),

    // `size(x)`, `md.currency(n, "USD")`, `rows.map(r, r.n)`.
    call_expression: ($) =>
      prec(
        PREC.member,
        seq(field("function", choice($.identifier, $.member_expression)), field("arguments", $.arguments)),
      ),
    arguments: ($) => seq("(", commaSeparated($._expression), ")"),

    // `a[i]`, and `a[?i]`, the element or the key's value as an optional (spec §8.2).
    index_expression: ($) =>
      prec(PREC.member, seq(field("object", $._expression), choice("[", "[?"), field("index", $._expression), "]")),

    parenthesized_expression: ($) => seq("(", $._expression, ")"),

    // A list's and a map's entries may be optional, `?x`: left out when none (spec §8.2).
    list: ($) => seq("[", commaSeparated(choice($._expression, $.optional_element)), "]"),
    optional_element: ($) => seq("?", $._expression),
    map: ($) => seq("{", commaSeparated($.map_entry), "}"),
    map_entry: ($) => seq(optional("?"), field("key", $._expression), ":", field("value", $._expression)),

    identifier: (_) => new RegExp(patterns.identifier),

    // The literals' forms are the ones every grammar shares (`syntax/patterns.js`).
    number: (_) => token(new RegExp(patterns.cel.number)),
    string: (_) => token(new RegExp(patterns.cel.string)),
    bytes: (_) => token(new RegExp(patterns.cel.bytes)),

    true: (_) => "true",
    false: (_) => "false",
    null: (_) => "null",

    comment: (_) => token(seq("//", /[^\r\n]*/)),
  },
});
