/**
 * LspClient — minimal JSON-RPC 2.0 client over a browser WebSocket.
 *
 * Responsibilities:
 *   - Connect to the LSP bridge WebSocket server.
 *   - Send JSON-RPC requests and await their responses.
 *   - Send JSON-RPC notifications (fire-and-forget).
 *   - Route incoming server notifications to registered handlers.
 *   - Provide high-level LSP lifecycle methods (initialize, openFile, etc.).
 */

export class LspClient {
  /**
   * @param {string} wsUrl - e.g. 'ws://localhost:3001'
   */
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this._ws = null;
    this._nextId = 1;
    /** @type {Map<number, { resolve: Function, reject: Function }>} */
    this._pending = new Map();
    /** @type {Map<string, Function>} */
    this._handlers = new Map();
    /** @type {Map<string, number>} uri → current version counter */
    this._fileVersions = new Map();
  }

  /** @returns {boolean} */
  get isConnected() {
    return this._ws?.readyState === WebSocket.OPEN;
  }

  /**
   * Open the WebSocket connection.
   * @returns {Promise<void>}
   */
  connect() {
    return new Promise((resolve, reject) => {
      this._ws = new WebSocket(this.wsUrl);
      this._ws.onopen = () => resolve();
      this._ws.onerror = () =>
        reject(new Error(`Cannot connect to LSP bridge at ${this.wsUrl}. Is it running?`));
      this._ws.onmessage = (event) => this._onMessage(JSON.parse(event.data));
      this._ws.onclose = () => {
        // Reject any in-flight requests
        for (const { reject } of this._pending.values()) {
          reject(new Error('LSP WebSocket closed'));
        }
        this._pending.clear();
      };
    });
  }

  /** Close the connection. */
  close() {
    this._ws?.close();
    this._ws = null;
  }

  // ─── JSON-RPC primitives ──────────────────────────────────────────────────

  /**
   * Send a request and wait for the response.
   * @param {string} method
   * @param {object} params
   * @returns {Promise<any>}
   */
  sendRequest(method, params) {
    const id = this._nextId++;
    return new Promise((resolve, reject) => {
      this._pending.set(id, { resolve, reject });
      this._send({ jsonrpc: '2.0', id, method, params });
    });
  }

  /**
   * Send a notification (no response expected).
   * @param {string} method
   * @param {object} params
   */
  sendNotification(method, params) {
    this._send({ jsonrpc: '2.0', method, params });
  }

  /**
   * Register a handler for notifications sent by the server.
   * @param {string} method
   * @param {(params: any) => void} handler
   */
  onNotification(method, handler) {
    this._handlers.set(method, handler);
  }

  // ─── LSP lifecycle ────────────────────────────────────────────────────────

  /**
   * Sync all project files to the bridge (writes them to a temp directory).
   * Returns the file:// URI of that directory so we can form correct URIs.
   *
   * @param {{ path: string, content: string }[]} files
   * @returns {Promise<{ rootUri: string }>}
   */
  syncWorkspace(files) {
    return this.sendRequest('workspace/syncFiles', { files });
  }

  /**
   * Run the LSP initialize → initialized handshake.
   * Must be called after syncWorkspace returns the rootUri.
   *
   * @param {string} rootUri - file:// URI returned by syncWorkspace
   * @returns {Promise<void>}
   */
  async initialize(rootUri) {
    await this.sendRequest('initialize', {
      processId: null,
      clientInfo: { name: 'DSX', version: '1.0' },
      rootUri,
      capabilities: {
        textDocument: {
          completion: {
            completionItem: { snippetSupport: false, documentationFormat: ['plaintext'] },
          },
          hover: { contentFormat: ['plaintext'] },
          publishDiagnostics: { relatedInformation: false },
        },
        workspace: { workspaceFolders: true },
      },
      workspaceFolders: [{ uri: rootUri, name: 'workspace' }],
    });
    // The initialized notification tells the server the client is ready
    this.sendNotification('initialized', {});
  }

  /**
   * Notify the server that a file has been opened.
   * @param {string} uri      - file:// URI
   * @param {string} languageId - 'python', 'javascript', etc.
   * @param {string} content
   */
  openFile(uri, languageId, content) {
    this._fileVersions.set(uri, 1);
    this.sendNotification('textDocument/didOpen', {
      textDocument: { uri, languageId, version: 1, text: content },
    });
  }

  /**
   * Notify the server of file content changes.
   * @param {string} uri
   * @param {string} content - full new content
   */
  changeFile(uri, content) {
    const version = (this._fileVersions.get(uri) ?? 0) + 1;
    this._fileVersions.set(uri, version);
    this.sendNotification('textDocument/didChange', {
      textDocument: { uri, version },
      contentChanges: [{ text: content }], // full-document sync (simpler than incremental)
    });
  }

  /**
   * Request completion items at a document position.
   * @param {string} uri
   * @param {{ line: number, character: number }} position - 0-based
   * @returns {Promise<any[]>}
   */
  async getCompletions(uri, position) {
    const result = await this.sendRequest('textDocument/completion', {
      textDocument: { uri },
      position,
      context: { triggerKind: 1 }, // 1 = Invoked
    });
    if (!result) return [];
    return Array.isArray(result) ? result : result.items ?? [];
  }

  /**
   * Request hover information at a document position.
   * @param {string} uri
   * @param {{ line: number, character: number }} position - 0-based
   * @returns {Promise<any | null>}
   */
  getHover(uri, position) {
    return this.sendRequest('textDocument/hover', {
      textDocument: { uri },
      position,
    });
  }

  // ─── internals ────────────────────────────────────────────────────────────

  _send(msg) {
    if (this.isConnected) {
      this._ws.send(JSON.stringify(msg));
    }
  }

  _onMessage(msg) {
    if (!msg) return;
    // Response to one of our requests
    if (msg.id !== undefined && this._pending.has(msg.id)) {
      const { resolve, reject } = this._pending.get(msg.id);
      this._pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message ?? 'LSP error'));
      else resolve(msg.result);
      return;
    }
    // Server-initiated notification (e.g. textDocument/publishDiagnostics)
    if (msg.method) {
      const handler = this._handlers.get(msg.method);
      if (handler) handler(msg.params);
    }
  }
}
