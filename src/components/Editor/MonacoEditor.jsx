/**
 * MonacoEditor — wrapper around @monaco-editor/react with Pyright LSP support.
 *
 * On mount      → registers LSP providers (completion, hover, diagnostics) once.
 * On file open  → sends textDocument/didOpen to Pyright.
 * On content change → sends debounced textDocument/didChange to Pyright.
 *
 * When LSP is ready the editor `path` uses the real file:// URI so Monaco
 * model URIs match what Pyright knows about on disk.
 */

import { useRef, useEffect, useCallback } from 'react';
import Editor from '@monaco-editor/react';
import { useFileContext } from '../../contexts/FileContext';
import { useLspContext } from '../../contexts/LspContext';
import { registerLspProviders } from '../../services/monacoLspIntegration';

/** @type {Record<string, string>} */
const EXT_LANG_MAP = {
  js: 'javascript', jsx: 'javascript', ts: 'typescript',  tsx: 'typescript',
  py: 'python',     json: 'json',      html: 'html',       css: 'css',
  md: 'markdown',   xml: 'xml',        yaml: 'yaml',       yml: 'yaml',
  sh: 'shell',      sql: 'sql',        csv: 'plaintext',   txt: 'plaintext',
};

/**
 * Derive a Monaco language ID from a file path.
 * @param {string} filePath
 * @returns {string}
 */
export function getLanguageFromPath(filePath) {
  const ext = filePath.split('.').pop()?.toLowerCase() ?? '';
  return EXT_LANG_MAP[ext] ?? 'plaintext';
}

/** Debounce delay (ms) before sending didChange to the LSP. */
const LSP_CHANGE_DEBOUNCE = 400;

export default function MonacoEditor() {
  const { openTabs, activeFile, updateFileContent } = useFileContext();
  const { ready, getClient, getFileUri, notifyFileOpen, notifyFileChange } = useLspContext();

  const monacoRef = useRef(null);
  const changeTimerRef = useRef(null);
  /** Track the last path we sent a didOpen for so we don't resend on re-render. */
  const lastOpenedPath = useRef(null);

  const tab = openTabs.find((t) => t.path === activeFile);

  // ── Register LSP providers once when Monaco is ready and LSP is ready ────
  useEffect(() => {
    if (!ready || !monacoRef.current) return;
    const client = getClient();
    if (!client) return;
    registerLspProviders(monacoRef.current, client);
  }, [ready, getClient]);

  // ── Send didOpen when the active tab changes ──────────────────────────────
  useEffect(() => {
    if (!tab || !ready || tab.path === lastOpenedPath.current) return;
    lastOpenedPath.current = tab.path;
    notifyFileOpen(tab.path, tab.content, tab.language);
  }, [tab?.path, ready, notifyFileOpen]);

  /**
   * Called once when Monaco mounts. Stores the monaco namespace so we can
   * register LSP providers as soon as LSP becomes ready.
   * @param {any} _editor
   * @param {typeof import('monaco-editor')} monaco
   */
  function handleMount(_editor, monaco) {
    monacoRef.current = monaco;
    // If LSP was already ready before mount, register now
    if (ready) {
      const client = getClient();
      if (client) registerLspProviders(monaco, client);
    }
  }

  /**
   * Debounced content-change handler.
   * Updates FileContext immediately (for the Save button), then notifies LSP
   * after the debounce window to avoid flooding Pyright with every keystroke.
   */
  const handleChange = useCallback(
    (value) => {
      if (!tab) return;
      const newContent = value ?? '';
      updateFileContent(tab.path, newContent);

      if (!ready) return;
      clearTimeout(changeTimerRef.current);
      changeTimerRef.current = setTimeout(() => {
        notifyFileChange(tab.path, newContent);
      }, LSP_CHANGE_DEBOUNCE);
    },
    [tab?.path, ready, updateFileContent, notifyFileChange]
  );

  if (!tab) {
    return (
      <div className="monaco-placeholder">
        <p>Open a file from the explorer to start editing.</p>
      </div>
    );
  }

  // Use the real file:// URI as the Monaco model path when LSP is active.
  // This ensures model.uri.toString() matches what Pyright tracks on disk.
  const monacoPath = ready ? getFileUri(tab.path) : tab.path;

  return (
    <Editor
      height="100%"
      language={tab.language}
      value={tab.content}
      theme="vs-dark"
      path={monacoPath}
      onMount={handleMount}
      onChange={handleChange}
      options={{
        fontSize: 14,
        minimap: { enabled: true },
        wordWrap: 'on',
        automaticLayout: true,
        suggestOnTriggerCharacters: true,
        quickSuggestions: true,
        tabSize: 2,
      }}
    />
  );
}

