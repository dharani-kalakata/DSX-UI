/**
 * LspContext — manages the LSP client lifecycle for the DSX workspace.
 *
 * What it does:
 *   1. Connects to the LSP bridge WebSocket server.
 *   2. Syncs project files to the bridge (which writes them to disk for Pyright).
 *   3. Sends the LSP initialize handshake.
 *   4. Exposes helpers so MonacoEditor can notify the server of file opens/changes.
 *   5. Provides ready/error state so the UI can show LSP status.
 */

import { createContext, useContext, useRef, useState, useCallback } from 'react';
import { LspClient } from '../services/lspClient';

const LSP_BRIDGE_URL = 'ws://localhost:3001';

const LspContext = createContext(null);

export function LspProvider({ children }) {
  const clientRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [workspaceUri, setWorkspaceUri] = useState('');

  /**
   * Full LSP startup sequence.
   *
   * Call this once when a project is opened, passing all Python file contents
   * so Pyright can do cross-file analysis from the start.
   *
   * @param {{ path: string, content: string }[]} files - Project files to sync.
   */
  const initLsp = useCallback(async (files) => {
    // Clean up any previous connection
    clientRef.current?.close();
    setReady(false);
    setError('');
    setWorkspaceUri('');

    const client = new LspClient(LSP_BRIDGE_URL);
    clientRef.current = client;

    try {
      await client.connect();
      const { rootUri } = await client.syncWorkspace(files);
      await client.initialize(rootUri);
      setWorkspaceUri(rootUri);
      setReady(true);
      console.log('[DSX LSP] Ready. Workspace root:', rootUri);
    } catch (err) {
      setError(err.message);
      console.warn(
        '[DSX LSP] Not available — cross-file completions disabled.',
        err.message
      );
    }
  }, []);

  /**
   * Build the absolute file:// URI for a relative project path.
   *
   * @param {string} relativePath - e.g. "src/utils.py"
   * @returns {string} e.g. "file:///tmp/dsx-workspace-abc/src/utils.py"
   */
  const getFileUri = useCallback(
    (relativePath) => {
      if (!workspaceUri) return relativePath;
      const clean = relativePath.replace(/\\/g, '/').replace(/^\//, '');
      return `${workspaceUri}/${clean}`;
    },
    [workspaceUri]
  );

  /**
   * Notify the language server that a file was opened in the editor.
   * This allows Pyright to start tracking that file for diagnostics.
   *
   * @param {string} relativePath - e.g. "my_module.py"
   * @param {string} content
   * @param {string} languageId  - e.g. "python"
   */
  const notifyFileOpen = useCallback(
    (relativePath, content, languageId) => {
      const client = clientRef.current;
      if (!client?.isConnected || !workspaceUri) return;
      client.openFile(getFileUri(relativePath), languageId, content);
    },
    [workspaceUri, getFileUri]
  );

  /**
   * Notify the language server of content changes (debounce before calling).
   *
   * @param {string} relativePath
   * @param {string} content
   */
  const notifyFileChange = useCallback(
    (relativePath, content) => {
      const client = clientRef.current;
      if (!client?.isConnected || !workspaceUri) return;
      client.changeFile(getFileUri(relativePath), content);
    },
    [workspaceUri, getFileUri]
  );

  /** @returns {LspClient | null} */
  const getClient = useCallback(() => clientRef.current, []);

  /** Disconnect and reset LSP state (called when leaving the editor). */
  const disconnect = useCallback(() => {
    clientRef.current?.close();
    clientRef.current = null;
    setReady(false);
    setWorkspaceUri('');
    setError('');
  }, []);

  const value = {
    ready,
    error,
    workspaceUri,
    initLsp,
    getFileUri,
    notifyFileOpen,
    notifyFileChange,
    getClient,
    disconnect,
  };

  return <LspContext.Provider value={value}>{children}</LspContext.Provider>;
}

/**
 * Hook to access the LSP context. Must be used within an LspProvider.
 * @returns {ReturnType<typeof LspProvider>}
 */
export function useLspContext() {
  const ctx = useContext(LspContext);
  if (!ctx) throw new Error('useLspContext must be used within an LspProvider');
  return ctx;
}
