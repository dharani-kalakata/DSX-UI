/**
 * monacoLspIntegration.js — wires Monaco language providers to an LspClient.
 *
 * Registers three things:
 *   1. Completion provider  — forwards textDocument/completion to Pyright.
 *   2. Hover provider       — forwards textDocument/hover to Pyright.
 *   3. Diagnostics listener — applies textDocument/publishDiagnostics squiggles.
 *
 * Registration is idempotent: calling this more than once for the same language
 * is a no-op (tracked via the module-level Set).
 */

/** Tracks which languages have already had providers registered. */
const _registeredLanguages = new Set();

/**
 * Register Monaco completion, hover, and diagnostics providers for Python.
 * Safe to call multiple times — only registers once per language.
 *
 * @param {typeof import('monaco-editor')} monacoApi - The Monaco namespace.
 * @param {import('./lspClient').LspClient} lspClient
 */
export function registerLspProviders(monacoApi, lspClient) {
  if (_registeredLanguages.has('python')) return;
  _registeredLanguages.add('python');

  const { languages, editor, MarkerSeverity } = monacoApi;

  // ── Completion ────────────────────────────────────────────────────────────
  languages.registerCompletionItemProvider('python', {
    triggerCharacters: ['.', '(', ' ', '"', "'"],

    async provideCompletionItems(model, position) {
      if (!lspClient.isConnected) return { suggestions: [] };

      const items = await lspClient
        .getCompletions(model.uri.toString(), {
          line: position.lineNumber - 1,      // LSP is 0-based
          character: position.column - 1,
        })
        .catch(() => []);

      return {
        suggestions: items.map((item) => ({
          label: item.label,
          kind: mapCompletionKind(languages, item.kind),
          insertText: item.insertText ?? item.label,
          detail: item.detail ?? '',
          documentation: extractDocumentation(item),
          sortText: item.sortText,
          filterText: item.filterText,
        })),
      };
    },
  });

  // ── Hover ─────────────────────────────────────────────────────────────────
  languages.registerHoverProvider('python', {
    async provideHover(model, position) {
      if (!lspClient.isConnected) return null;

      const result = await lspClient
        .getHover(model.uri.toString(), {
          line: position.lineNumber - 1,
          character: position.column - 1,
        })
        .catch(() => null);

      if (!result?.contents) return null;

      const contents = Array.isArray(result.contents)
        ? result.contents
        : [result.contents];

      return {
        contents: contents
          .map((c) => (typeof c === 'string' ? c : c.value))
          .filter(Boolean)
          .map((value) => ({ value })),
      };
    },
  });

  // ── Diagnostics (squiggly underlines) ─────────────────────────────────────
  lspClient.onNotification('textDocument/publishDiagnostics', ({ uri, diagnostics }) => {
    const model = editor.getModels().find((m) => m.uri.toString() === uri);
    if (!model) return;

    const markers = diagnostics.map((d) => ({
      severity: mapSeverity(MarkerSeverity, d.severity),
      startLineNumber: d.range.start.line + 1,
      startColumn: d.range.start.character + 1,
      endLineNumber: d.range.end.line + 1,
      endColumn: d.range.end.character + 1,
      message: d.message,
      source: d.source ?? 'pyright',
    }));

    editor.setModelMarkers(model, 'pyright', markers);
  });
}

// ─── Mapping helpers ──────────────────────────────────────────────────────────

/**
 * Convert an LSP CompletionItemKind number to a Monaco CompletionItemKind.
 * LSP spec: https://microsoft.github.io/language-server-protocol/specification
 *
 * @param {typeof import('monaco-editor').languages} languages
 * @param {number} kind
 */
function mapCompletionKind(languages, kind) {
  const K = languages.CompletionItemKind;
  const table = {
    1: K.Text,      2: K.Method,     3: K.Function, 4: K.Constructor,
    5: K.Field,     6: K.Variable,   7: K.Class,    8: K.Interface,
    9: K.Module,    10: K.Property,  11: K.Unit,    12: K.Value,
    13: K.Enum,     14: K.Keyword,   15: K.Snippet, 16: K.Color,
    17: K.File,     18: K.Reference, 19: K.Folder,  20: K.EnumMember,
    21: K.Constant, 22: K.Struct,    23: K.Event,   24: K.Operator,
    25: K.TypeParameter,
  };
  return table[kind] ?? K.Text;
}

/**
 * Convert an LSP DiagnosticSeverity (1–4) to a Monaco MarkerSeverity.
 * @param {typeof import('monaco-editor').MarkerSeverity} MarkerSeverity
 * @param {number} severity
 */
function mapSeverity(MarkerSeverity, severity) {
  return (
    {
      1: MarkerSeverity.Error,
      2: MarkerSeverity.Warning,
      3: MarkerSeverity.Info,
      4: MarkerSeverity.Hint,
    }[severity] ?? MarkerSeverity.Error
  );
}

/**
 * Extract documentation from a completion item into Monaco's MarkdownString format.
 * @param {object} item - LSP CompletionItem
 */
function extractDocumentation(item) {
  if (!item.documentation) return undefined;
  if (typeof item.documentation === 'string') return { value: item.documentation };
  return { value: item.documentation.value ?? '' };
}
