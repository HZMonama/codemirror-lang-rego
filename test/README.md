# Rego Language Test Cases

This document explains the test cases for the Rego language parser and serves as a guide to understanding Rego's syntax and nuances.

## Overview

[Rego](https://www.openpolicyagent.org/docs/latest/policy-language/) is the policy language used by Open Policy Agent (OPA). It's a declarative language designed for expressing policies over complex hierarchical data structures.

The test cases in `cases.txt` use the Lezer test format where each test consists of:
1. A test name (preceded by `#`)
2. The Rego code to parse
3. `==>` separator
4. The expected parse tree structure

---

## Package & Import System

### Package Declaration

Every Rego file begins with a package declaration that defines its namespace.

```rego
package example
package example.policy.rules
```

**Nuances:**
- Package paths use dot notation to create hierarchical namespaces
- The package name becomes the path under which all rules in the file are accessible
- Packages map to the `data` document hierarchy (e.g., `package foo.bar` → `data.foo.bar`)

### Import Statement

Imports bring external data or other packages into scope.

```rego
import data.users
import future.keywords.if as kw
```

**Nuances:**
- `data.*` imports reference the data document
- `input.*` references the input document (the data being evaluated)
- `future.keywords.*` enables newer Rego keywords like `if`, `in`, `contains`, `every`
- The `as` keyword creates an alias for the imported reference
- Import paths can include reserved words like `if`, `as`, `in` when part of the path

---

## Rules

Rules are the fundamental building blocks of Rego policies.

### Simple Boolean Rule

```rego
allow = true
```

Defines a rule that evaluates to `true`. Uses `=` for unification/assignment.

### Default Rule

```rego
default allow = false
```

**Nuances:**
- `default` provides a fallback value when no other rule definitions match
- Without a default, undefined rules return `undefined` rather than `false`
- Critical for ensuring policies always return a value

### Rule with Body

```rego
allow if {
  input.user == "admin"
  input.active == true
}
```

**Nuances:**
- The `if` keyword (from `future.keywords`) makes rule conditions explicit
- Multiple statements in a body are implicitly ANDed together
- All statements must be true for the rule to be true
- Statements can be separated by newlines or semicolons

### Rule with Indexed Head

```rego
users[name] = user if {
  user := data.users[name]
}
```

**Nuances:**
- Creates a partial rule that generates key-value pairs
- `name` is a variable that iterates over possible values
- The result is an object/set rather than a single value

### Contains Rule

```rego
violations contains msg if {
  msg := "error"
}
```

**Nuances:**
- `contains` keyword explicitly creates a partial set rule
- Each matching `msg` is added to the `violations` set
- Preferred over the older `violations[msg]` syntax for clarity

---

## Literals

### Number Literals

```rego
x := 42      # integer
y := 3.14    # float
z := 1e10    # scientific notation
```

Rego supports integers, floating-point numbers, and scientific notation.

### String Literals

```rego
a := "hello"      # regular string with escape sequences
b := `raw string` # raw string (no escape processing)
```

**Nuances:**
- Double-quoted strings support escape sequences (`\n`, `\t`, etc.)
- Backtick strings are raw—backslashes are literal characters
- Raw strings are useful for regex patterns and file paths

### Null Literal

```rego
x := null
```

Represents the absence of a value, similar to JSON null.

---

## Data Structures

### Array Literal

```rego
arr := [1, 2, 3]
```

Ordered, zero-indexed collections. Can contain mixed types.

### Object Literal

```rego
obj := {"name": "alice", "age": 30}
```

Key-value mappings. Keys can be strings, numbers, or booleans.

### Set Literal

```rego
s := {1, 2, 3}
```

**Nuances:**
- Sets are unordered collections of unique values
- Empty sets MUST use `set()` constructor (since `{}` is an empty object)
- Single-element sets like `{x}` are distinguishable from comprehensions by the absence of `|`

### Empty Set Constructor

```rego
s := set()
```

The only way to create an empty set, since `{}` creates an empty object.

---

## Operators

### Assignment Operators

- `:=` — Local variable assignment (creates a new binding)
- `=` — Unification (can be used for assignment or comparison)

**Nuances:**
- Use `:=` when you know you're creating a new variable
- `=` performs unification and can work bidirectionally

### Comparison Operators

```rego
a == b   # equality
c != d   # inequality
e < f    # less than
g >= h   # greater than or equal
```

### Binary Operators

```rego
x := 1 + 2 * 3
```

Arithmetic: `+`, `-`, `*`, `/`, `%`

**Nuances:**
- Standard operator precedence applies (multiplication before addition)
- Division of integers may produce floats

### Logical Operators

```rego
a && b || c
```

- `&&` — logical AND
- `||` — logical OR

**Nuances:**
- `&&` has higher precedence than `||`
- In rule bodies, statements are implicitly ANDed

### Unary Not

```rego
!valid
not some_rule
```

**Nuances:**
- `!` is the negation operator for expressions
- `not` keyword negates rule references (different semantics)
- Negation in Rego uses "negation as failure"—something is `not true` if it cannot be proven true

---

## Member Access

### Dot Notation

```rego
user := data.users.alice
```

Access nested fields using dots. The path must exist.

### Bracket Notation

```rego
user := data.users[name]
```

**Nuances:**
- Brackets allow dynamic key access
- If `name` is unbound, this iterates over all keys
- Can use variables, strings, or numbers as keys

### Wildcard Access

```rego
x := input.items[_]
```

**Nuances:**
- The `_` wildcard matches any key/index
- Used for iteration without binding the key to a variable
- Each use of `_` is independent (doesn't bind)

---

## Iteration & Quantifiers

### Some Expression

```rego
some x in items
some i, x in items
```

**Nuances:**
- `some` explicitly introduces iteration variables
- Single variable iterates over values
- Two variables iterate over index/key and value pairs
- Makes iteration intent explicit (preferred over implicit iteration)

### Every Expression

```rego
every x in items { x > 0 }
```

Universal quantification—the body must be true for all elements.

---

## Comprehensions

Comprehensions generate collections from iteration.

### Array Comprehension

```rego
nums := [x | x := input.items[_]; x > 0]
```

**Structure:** `[<term> | <query>]`

**Nuances:**
- Generates an ordered array
- The query (after `|`) defines iteration and filtering
- Statements in the query are separated by `;`
- The term (before `|`) is collected for each successful query

### Set Comprehension

```rego
admins := {user | user := data.users[_]; user.role == "admin"}
```

**Structure:** `{<term> | <query>}`

Generates an unordered set of unique values.

### Object Comprehension

```rego
name_to_age := {name: age | person := data.people[_]; name := person.name; age := person.age}
```

**Structure:** `{<key>: <value> | <query>}`

Generates an object from key-value pairs.

---

## Comments

### Line Comments

```rego
# This is a comment
package foo
```

**Nuances:**
- Comments start with `#` and extend to end of line
- No block comment syntax in Rego
- Comments are preserved in the parse tree (useful for documentation extraction)

---

## Function Calls

```rego
count(users)
startswith(name, "admin")
```

**Nuances:**
- Rego has many built-in functions (string manipulation, aggregation, etc.)
- User-defined functions are declared as rules with arguments
- Functions are called within rule bodies or expressions

---

## Grammar Notes

### Tree Structure

The parser produces a tree with these key node types:

- `Script` — Root node containing all declarations
- `PackageDeclaration` — Package statement
- `ImportStatement` — Import statement
- `Rule` — A policy rule
- `RuleHead` — The left-hand side of a rule
- `Body` — Rule conditions in `{ }`
- `Statement` — Individual condition in a body
- `Expression` — Any expression
- `Query` — Comprehension body (`;`-separated statements)
- `QueryStatement` — Statement within a comprehension

### Token Types

Key tokens recognized by the lexer:

- `Identifier` — Variable and rule names
- `Wildcard` — The `_` anonymous variable
- `Var` — Variables prefixed with `$` (used in some contexts)
- `Number`, `String`, `RawString` — Literal values
- `CompareOp` — `==`, `!=`, `<`, `>`, `<=`, `>=`
- `AssignOp` — `:=`, `=`
- `LineComment` — Comments starting with `#`

---

## Running Tests

Tests are run using:

```bash
npm run test
```

This uses Mocha with the Lezer test utilities to verify that each code snippet produces the expected parse tree.
