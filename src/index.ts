import { parser } from "./syntax.grammar.ts";
import {
  LRLanguage,
  LanguageSupport,
  indentNodeProp,
  foldNodeProp,
  foldInside,
  delimitedIndent,
  syntaxTree,
} from "@codemirror/language";
import { styleTags } from "@lezer/highlight";
import {
  completeFromList,
  CompletionContext,
  Completion,
} from "@codemirror/autocomplete";
import { Extension, StateField, StateEffect, Facet } from "@codemirror/state";
import { hoverTooltip, Tooltip } from "@codemirror/view";
import { regoHighlighting } from "./highlight.ts";
import capabilities from "./capabilities.json";

// ============================================================================
// Types
// ============================================================================

/**
 * Represents a node in a JSON schema tree for autocomplete purposes.
 */
export interface SchemaNode {
  type: "object" | "array" | "string" | "number" | "boolean" | "null";
  children?: Record<string, SchemaNode>;
  arrayItemType?: SchemaNode;
  example?: unknown;
  source?: string;
}

/**
 * Context for `input` and `data` autocomplete.
 * Pass parsed JSON schemas to enable context-aware completions.
 */
export interface RegoDataContext {
  input: SchemaNode | null;
  data: SchemaNode | null;
}

/**
 * Configuration options for the Rego language extension.
 */
export interface RegoConfig {
  /**
   * Enable autocomplete for Rego keywords and OPA built-in functions.
   * @default true
   */
  autocomplete?: boolean;

  /**
   * Enable hover tooltips for built-in functions.
   * @default true
   */
  hover?: boolean;

  /**
   * Initial data context for `input.*` and `data.*` completions.
   * Can be updated dynamically using `updateRegoDataContext`.
   */
  dataContext?: RegoDataContext;
}

// ============================================================================
// Internal: Capabilities
// ============================================================================

interface BuiltInFunction {
  name: string;
  description?: string;
  decl?: {
    args?: Array<{ type: string }>;
    result?: { type: string };
  };
}

interface Capabilities {
  builtins?: BuiltInFunction[];
}

const typedCapabilities = capabilities as Capabilities;

const builtInCompletions: Completion[] = (typedCapabilities.builtins || []).map(
  (b: BuiltInFunction) => ({
    label: b.name,
    type: "function",
    detail: "built-in",
    info: b.description || "Rego built-in function",
  })
);

const keywordCompletions: Completion[] = [
  { label: "package", type: "keyword", info: "Package declaration" },
  { label: "import", type: "keyword", info: "Import statement" },
  { label: "default", type: "keyword", info: "Default rule value" },
  { label: "some", type: "keyword", info: "Existential quantifier" },
  { label: "every", type: "keyword", info: "Universal quantifier" },
  { label: "if", type: "keyword", info: "Conditional clause" },
  { label: "else", type: "keyword", info: "Else clause" },
  { label: "contains", type: "keyword", info: "Partial set rule" },
  { label: "with", type: "keyword", info: "Mock/replace value" },
  { label: "in", type: "keyword", info: "Set membership" },
  { label: "not", type: "keyword", info: "Negation" },
  { label: "as", type: "keyword", info: "Alias" },
  { label: "true", type: "constant", info: "Boolean true" },
  { label: "false", type: "constant", info: "Boolean false" },
  { label: "null", type: "constant", info: "Null value" },
  { label: "set", type: "function", info: "Empty set constructor" },
];

const allCompletions: Completion[] = [
  ...builtInCompletions,
  ...keywordCompletions,
];

// ============================================================================
// Data Context State Management
// ============================================================================

const defaultDataContext: RegoDataContext = { input: null, data: null };

/**
 * State effect to update the data context dynamically.
 */
export const setRegoDataContext = StateEffect.define<RegoDataContext>();

/**
 * State field that holds the current data context.
 */
export const regoDataContextField = StateField.define<RegoDataContext>({
  create() {
    return defaultDataContext;
  },
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setRegoDataContext)) {
        return effect.value;
      }
    }
    return value;
  },
});

/**
 * Create an extension that initializes the data context.
 * Use this when setting up the editor with an initial context.
 *
 * @example
 * ```ts
 * EditorState.create({
 *   extensions: [
 *     rego(),
 *     regoDataContext({ input: myInputSchema, data: myDataSchema })
 *   ]
 * })
 * ```
 */
export function regoDataContext(context: RegoDataContext): Extension {
  return regoDataContextField.init(() => context);
}

/**
 * Dispatch this effect to update the data context on a live editor.
 *
 * @example
 * ```ts
 * view.dispatch({
 *   effects: setRegoDataContext.of({ input: newSchema, data: null })
 * })
 * ```
 */
// Re-export for convenience
export { setRegoDataContext as updateRegoDataContext };

// ============================================================================
// Schema Helpers (for data context completions)
// ============================================================================

function getCompletionsForPath(
  context: RegoDataContext,
  path: string
): Completion[] {
  const parts = path.split(".").filter(Boolean);
  if (parts.length === 0) return [];

  const root = parts[0] === "input" ? context.input : context.data;
  if (!root) return [];

  let node: SchemaNode | null = root;
  for (let i = 1; i < parts.length && node; i++) {
    if (node.type === "object" && node.children) {
      node = node.children[parts[i]] || null;
    } else if (node.type === "array" && node.arrayItemType) {
      node = node.arrayItemType;
    } else {
      node = null;
    }
  }

  if (!node || node.type !== "object" || !node.children) return [];

  return Object.entries(node.children).map(([key, child]) => ({
    label: key,
    type: child.type === "object" ? "property" : "variable",
    detail: child.type,
    info: child.example !== undefined ? `Example: ${JSON.stringify(child.example)}` : undefined,
  }));
}

function getTooltipForPath(
  context: RegoDataContext,
  path: string
): string | null {
  const parts = path.split(".").filter(Boolean);
  if (parts.length === 0) return null;

  const root = parts[0] === "input" ? context.input : context.data;
  if (!root) return null;

  let node: SchemaNode | null = root;
  for (let i = 1; i < parts.length && node; i++) {
    if (node.type === "object" && node.children) {
      node = node.children[parts[i]] || null;
    } else if (node.type === "array" && node.arrayItemType) {
      node = node.arrayItemType;
    } else {
      node = null;
    }
  }

  if (!node) return null;

  let tooltip = `**${path}**: ${node.type}`;
  if (node.source) tooltip += ` (from ${node.source})`;
  if (node.example !== undefined) {
    tooltip += `\n\nExample: \`${JSON.stringify(node.example)}\``;
  }
  return tooltip;
}

// ============================================================================
// Completion Source
// ============================================================================

function regoCompletionSource(context: CompletionContext) {
  const nodeBefore = syntaxTree(context.state).resolveInner(context.pos, -1);

  // Don't complete inside strings or comments
  if (
    nodeBefore.name === "String" ||
    nodeBefore.name === "RawString" ||
    nodeBefore.name === "LineComment"
  ) {
    return null;
  }

  // Check for input.* or data.* path completions
  const line = context.state.doc.lineAt(context.pos);
  const textBefore = line.text.slice(0, context.pos - line.from);
  const pathMatch = textBefore.match(
    /(input|data)(\.[a-zA-Z_][a-zA-Z0-9_]*)*\.?$/
  );

  if (pathMatch) {
    const dataContext = context.state.field(regoDataContextField, false);
    if (dataContext) {
      const fullPath = pathMatch[0].replace(/\.$/, "");
      const completions = getCompletionsForPath(dataContext, fullPath);
      if (completions.length > 0) {
        return {
          from: context.pos,
          options: completions,
          validFor: /^[a-zA-Z_][a-zA-Z0-9_]*$/,
        };
      }
    }
  }

  // Fall back to keyword/builtin completions
  const word = context.matchBefore(/\w*/);
  if (!word || (word.from === word.to && !context.explicit)) return null;

  return {
    from: word.from,
    options: allCompletions,
    validFor: /^\w*$/,
  };
}

// ============================================================================
// Hover Tooltips
// ============================================================================

function regoHoverTooltip(
  view: import("@codemirror/view").EditorView,
  pos: number
): Tooltip | null {
  const { state } = view;
  const line = state.doc.lineAt(pos);
  const lineText = line.text;
  const linePos = pos - line.from;

  // Find word boundaries
  let start = linePos;
  let end = linePos;
  while (start > 0 && /[\w.]/.test(lineText[start - 1])) start--;
  while (end < lineText.length && /[\w.]/.test(lineText[end])) end++;

  const word = lineText.slice(start, end);
  if (!word) return null;

  // Check for input.* or data.* paths
  if (word.startsWith("input.") || word.startsWith("data.")) {
    const dataContext = state.field(regoDataContextField, false);
    if (dataContext) {
      const tooltip = getTooltipForPath(dataContext, word);
      if (tooltip) {
        return {
          pos: line.from + start,
          end: line.from + end,
          above: true,
          create: () => {
            const dom = document.createElement("div");
            dom.className = "cm-tooltip-rego";
            dom.style.padding = "4px 8px";
            dom.style.whiteSpace = "pre-wrap";
            dom.textContent = tooltip;
            return { dom };
          },
        };
      }
    }
  }

  // Check for built-in function hover
  const builtin = typedCapabilities.builtins?.find((b) => b.name === word);
  if (builtin) {
    return {
      pos: line.from + start,
      end: line.from + end,
      above: true,
      create: () => {
        const dom = document.createElement("div");
        dom.className = "cm-tooltip-rego";
        dom.style.padding = "4px 8px";
        dom.style.maxWidth = "400px";
        dom.innerHTML = `<strong>${builtin.name}</strong><br>${builtin.description || "Rego built-in function"}`;
        return { dom };
      },
    };
  }

  return null;
}

// ============================================================================
// Language Definition
// ============================================================================

/**
 * The Rego LRLanguage instance with syntax highlighting and indentation.
 */
export const regoLanguage = LRLanguage.define({
  name: "rego",
  parser: parser.configure({
    props: [
      indentNodeProp.add({
        Body: delimitedIndent({ closing: "}" }),
        ArrayConstruct: delimitedIndent({ closing: "]" }),
        ObjectConstruct: delimitedIndent({ closing: "}" }),
        SetConstruct: delimitedIndent({ closing: "}" }),
      }),
      foldNodeProp.add({
        Body: foldInside,
        ArrayConstruct: foldInside,
        ObjectConstruct: foldInside,
        SetConstruct: foldInside,
      }),
      styleTags(regoHighlighting),
    ],
  }),
  languageData: {
    commentTokens: { line: "#" },
    closeBrackets: { brackets: ["(", "[", "{", '"', "`"] },
  },
});

// ============================================================================
// Public API
// ============================================================================

/**
 * Create a Rego language extension for CodeMirror 6.
 *
 * @param config - Optional configuration for autocomplete, hover, and data context.
 * @returns A `LanguageSupport` instance to add to your editor.
 *
 * @example
 * ```ts
 * import { rego } from 'codemirror-lang-rego';
 *
 * const state = EditorState.create({
 *   extensions: [rego()]
 * });
 * ```
 *
 * @example With data context for advanced autocomplete:
 * ```ts
 * import { rego, regoDataContext, setRegoDataContext } from 'codemirror-lang-rego';
 *
 * const state = EditorState.create({
 *   extensions: [
 *     rego({ autocomplete: true, hover: true }),
 *     regoDataContext({
 *       input: { type: 'object', children: { user: { type: 'string' } } },
 *       data: null
 *     })
 *   ]
 * });
 *
 * // Later, update the context dynamically:
 * view.dispatch({ effects: setRegoDataContext.of(newContext) });
 * ```
 */
export function rego(config: RegoConfig = {}): LanguageSupport {
  const { autocomplete = true, hover = true, dataContext } = config;

  const extensions: Extension[] = [regoDataContextField];

  if (dataContext) {
    extensions.push(regoDataContextField.init(() => dataContext));
  }

  if (autocomplete) {
    extensions.push(
      regoLanguage.data.of({
        autocomplete: regoCompletionSource,
      })
    );
  }

  if (hover) {
    extensions.push(hoverTooltip(regoHoverTooltip));
  }

  return new LanguageSupport(regoLanguage, extensions);
}

export default rego;