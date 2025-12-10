# Rego Grammar Documentation

This document describes the Lezer grammar for the Rego policy language, explaining the structure, design decisions, and key components.

## Overview

The grammar is written for [Lezer](https://lezer.codemirror.net/), the parser system used by CodeMirror 6. It defines how Rego source code is tokenized and parsed into a syntax tree.

**Reference:** [Rego Policy Language Specification](https://www.openpolicyagent.org/docs/latest/policy-language/)

---

## Grammar Structure

### Top-Level Structure

```
@top Script {
  PackageDeclaration?
  ImportStatement*
  (Rule | defaultKeyword Rule)*
}
```

A Rego file (Script) consists of:
1. An optional package declaration
2. Zero or more import statements
3. Zero or more rules (optionally prefixed with `default`)

### Skip Rules

```
@skip { space | LineComment }
```

Whitespace and line comments are automatically skipped between tokens.

---

## Key Grammar Rules

### Package Declaration

```
PackageDeclaration {
  kw<"package"> Identifier ("." Identifier)*
}
```

Defines the namespace for the policy module. Package paths use dot notation.

### Import Statement

```
ImportStatement {
  kw<"import"> (Identifier | kw<"future"> | kw<"if"> | ...) 
    ("." (Identifier | kw<"future"> | kw<"if"> | ...))* 
    (kw<"as"> Identifier)?
}
```

**Design Decision:** Import paths can include reserved words like `future`, `if`, `as`, etc. This is necessary because `import future.keywords.if` is valid Rego. The grammar explicitly lists these keywords as alternatives to `Identifier` in import paths.

### Rule

```
Rule {
  RuleHead
  (
    kw<"if"> Body |
    kw<"else"> (AssignOp Expression)? (kw<"if">)? Body |
    AssignOp Expression (kw<"if"> Body)? |
    kw<"contains"> Expression (kw<"if"> Body)? |
    Body
  )?
}
```

Rules support multiple forms:
- **Conditional:** `allow if { ... }`
- **Else chains:** `allow if { ... } else { ... }`
- **Assignment:** `x := value` or `x = value`
- **Assignment with condition:** `x := value if { ... }`
- **Contains (partial sets):** `violations contains msg if { ... }`
- **Implicit body:** `allow { ... }` (legacy syntax)

### Rule Head

```
RuleHead {
  Identifier ("." Identifier)* (
    ArgList |
    "[" (Identifier | String | Number | Var | Wildcard) "]"
  )*
}
```

Supports:
- Simple names: `allow`
- Reference heads: `fruit.apple.seeds`
- Indexed heads: `users[name]`
- Function heads: `get_user(id)`
- Combinations: `data.users[name]`

### Body vs Query

**Body** — Used in rule definitions, wrapped in curly braces:
```
Body {
  "{" Statement+ "}"
}
```

**Query** — Used inside comprehensions, semicolon-separated without braces:
```
Query {
  QueryStatement (";" QueryStatement)*
}
```

**Design Decision:** Comprehensions use `Query` because their syntax is `[x | query]` where the query contains semicolon-separated statements, not a braced block.

### Statement

```
Statement {
  (
    (kw<"some"> | kw<"every">) (Identifier ("," Identifier)* | InExpression) |
    kw<"not">? Expression
  )
  (kw<"with"> Expression (kw<"as"> Expression)?)*
  ";"?
}
```

Statements can be:
- Quantified: `some x in items`, `every x in items { ... }`
- Negated: `not some_rule`
- Plain expressions: `input.user == "admin"`
- With mocking: `expr with input.x as "value"`

### Expression

```
Expression {
  Literal |
  Var |
  ParenthesizedExpression |
  ArrayComprehension |
  SetComprehension |
  ObjectComprehension |
  Object |
  Array |
  Set |
  CallExpression |
  MemberExpression |
  UnaryExpression |
  BinaryExpression |
  Identifier
}
```

**Design Decision:** Comprehensions are listed before `BinaryExpression` because `{x | ...}` should be parsed as a comprehension, not as a set with a binary OR expression.

### Comprehensions

```
ArrayComprehension { "[" Expression "|" Query "]" }
SetComprehension   { "{" Expression "|" Query "}" }
ObjectComprehension { "{" ObjectItem !comprehension "|" Query "}" }
```

All comprehensions use `|` as the separator between the output term and the query.

### Set Literal

```
Set { 
  kw<"set"> "(" ")" | 
  "{" Expression "," Expression ("," Expression)* ","? "}" |
  "{" Expression ","? "}"
}
```

**Design Decision:** The grammar distinguishes between:
- Empty set: `set()` (special constructor)
- Multi-element set: `{a, b, c}`
- Single-element set: `{a}` or `{a,}`

This avoids ambiguity with set comprehensions `{x | ...}`.

---

## Precedence

### Expression Precedence

```
@precedence { 
  assign @right,
  in @left,
  logic @left,
  compare @left,
  bitwise @left,
  add @left,
  mult @left,
  prefix,
  objectItem,
  member @left,
  call @left,
  comprehension
}
```

From lowest to highest priority:
1. `assign` — Assignment (`:=`, `=`)
2. `in` — Membership (`in`)
3. `logic` — Logical operators (`&&`, `||`)
4. `compare` — Comparison (`==`, `!=`, `<`, etc.)
5. `bitwise` — Bitwise AND (`&`)
6. `add` — Addition/subtraction (`+`, `-`)
7. `mult` — Multiplication/division (`*`, `/`, `%`)
8. `prefix` — Unary operators (`!`, `-`)
9. `objectItem` — Object key-value pairs
10. `member` — Member access (`.`, `[]`)
11. `call` — Function calls
12. `comprehension` — Comprehension pipe

### Token Precedence

```
@tokens {
  ...
  @precedence { Identifier, Wildcard }
}
```

When tokens overlap:
- `_foo` matches `Identifier` (has characters after underscore)
- `_` matches `Wildcard` (lone underscore)

---

## Token Definitions

### Identifiers and Variables

| Token | Pattern | Examples |
|-------|---------|----------|
| `Identifier` | Letter or underscore followed by alphanumerics | `allow`, `user_name`, `_private` |
| `Wildcard` | Single underscore | `_` |
| `Var` | Dollar sign followed by alphanumerics | `$x`, `$0` |

### Literals

| Token | Pattern | Examples |
|-------|---------|----------|
| `Number` | Digits with optional decimal and exponent | `42`, `3.14`, `1e10` |
| `String` | Double-quoted with escapes | `"hello"`, `"line\n"` |
| `RawString` | Backtick-quoted, no escapes | `` `raw` `` |

### Operators

| Token | Pattern | Usage |
|-------|---------|-------|
| `CompareOp` | `==`, `!=`, `<=`, `>=`, `<`, `>` | Comparison |
| `AssignOp` | `:=`, `=` | Assignment/unification |
| `logicAnd` | `&&` | Logical AND |
| `logicOr` | `\|\|` | Logical OR |
| `logicNot` | `!` | Logical NOT |
| `plus`, `minus`, `times`, `divide`, `mod` | `+`, `-`, `*`, `/`, `%` | Arithmetic |
| `bitwiseAnd` | `&` | Bitwise AND |

### Comments

```
LineComment { "#" ![\n]* }
```

Line comments start with `#` and extend to end of line.

---

## Keyword Handling

```
kw<term> { @specialize[@name={term}]<Identifier, term> }
```

Keywords are implemented using Lezer's `@specialize` mechanism:
- Keywords are initially tokenized as `Identifier`
- In grammar contexts where a keyword is expected, the identifier is specialized
- This allows keywords to be used as identifiers in other contexts

**Keywords:** `package`, `import`, `as`, `if`, `else`, `default`, `not`, `some`, `every`, `in`, `contains`, `with`, `true`, `false`, `null`, `set`, `future`

---

## Design Decisions

### Why No Bitwise OR (`|`)?

The pipe character `|` is used as the comprehension separator (`[x | ...]`). Including it as a binary operator would create ambiguity:

```rego
{x | y}  # Is this a set comprehension or set union?
```

Since comprehensions are far more common than bitwise OR in Rego policies, we prioritize comprehension parsing. Set union can still be achieved using built-in functions.

### Why Separate Query and Body?

Rule bodies use curly braces:
```rego
allow if {
  condition1
  condition2
}
```

Comprehension queries don't:
```rego
[x | x := items[_]; x > 0]
```

Using separate rules (`Body` and `Query`) clarifies this distinction and simplifies the grammar.

### Why Allow Keywords in Import Paths?

The `future.keywords.*` imports are essential for enabling new Rego features:
```rego
import future.keywords.if
import future.keywords.in
```

Since `if` and `in` are keywords, the import rule explicitly allows them in path positions.

### Why Token Precedence for Identifier/Wildcard?

Rego uses `_` as an anonymous variable for iteration:
```rego
data.users[_]
```

But identifiers can start with underscore:
```rego
_private := "value"
```

The token precedence ensures:
- `_` alone → `Wildcard`
- `_foo` → `Identifier`

---

## Known Limitations

1. **Bitwise OR (`|`)** — Not supported as binary operator due to conflict with comprehension syntax

2. **Block Comments** — Rego only supports line comments (`#`), no block comment syntax

3. **Every Expression Blocks** — The `every x in items { ... }` syntax with inline block is partially supported

4. **Complex Reference Heads** — Very deep reference heads like `a.b.c.d[e].f(g)` may have edge cases

5. **Negative Numbers** — `-5` is parsed as unary minus applied to `5`, not as a negative literal

---

## File Structure

```
src/
├── syntax.grammar      # This grammar file
├── syntax.grammar.ts   # Generated parser (do not edit)
├── syntax.grammar.terms.ts  # Generated term IDs
├── index.ts           # Language package exports
├── highlight.ts       # Syntax highlighting rules
└── ...
```

The grammar file is compiled using:
```bash
npm run build:grammar
# or
lezer-generator src/syntax.grammar -o src/syntax.grammar.ts
```
