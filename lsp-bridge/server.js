/**
 * DSX LSP Bridge — WebSocket-to-stdio proxy for the Pyright language server.
 *
 * Architecture:
 *   Browser (Monaco)  <──WebSocket──>  This bridge  <──stdin/stdout──>  pyright-langserver
 *
 * Flow per connection:
 *   1. Browser connects via WebSocket.
 *   2. Browser sends custom "workspace/syncFiles" with all project file contents.
 *   3. Bridge writes those files to a temp directory so Pyright can read them.
 *   4. Bridge spawns pyright-langserver --stdio pointed at that temp workspace.
 *   5. All subsequent JSON-RPC LSP messages are forwarded in both directions.
 *   6. On disconnect, the temp directory is deleted and Pyright is killed.
 */

'use strict';

const { WebSocketServer } = require('ws');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const os = require('os');
const path = require('path');
const fs = require('fs');

const PORT = 3001;

const wss = new WebSocketServer({ port: PORT });
console.log(`[DSX LSP Bridge] Listening on ws://localhost:${PORT}`);

wss.on('connection', (ws) => {
  console.log('[DSX LSP Bridge] Client connected.');

  /** @type {import('child_process').ChildProcess | null} */
  let pyright = null;

  /** Absolute path to the temp workspace directory for this session. */
  let workspaceDir = null;

  /** Partial stdout data waiting for a complete Content-Length frame. */
  let stdoutBuffer = '';

  // ─── Custom message handlers ────────────────────────────────────────────

  /**
   * Write project files to a temp directory, spawn Pyright, and reply with
   * the workspace root URI so the browser can construct correct file:// URIs.
   *
   * @param {number|string} requestId  - JSON-RPC request id to reply to.
   * @param {{ path: string, content: string }[]} files
   */
  function handleSyncFiles(requestId, files) {
    workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsx-workspace-'));
    console.log(`[DSX LSP Bridge] Workspace: ${workspaceDir}`);

    // Write every file (preserving subdirectory structure)
    for (const file of files) {
      const absPath = path.join(workspaceDir, file.path.replace(/^[/\\]/, ''));
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, file.content, 'utf8');
    }

    // A minimal pyrightconfig.json improves analysis quality
    fs.writeFileSync(
      path.join(workspaceDir, 'pyrightconfig.json'),
      JSON.stringify({ pythonVersion: '3.10', typeCheckingMode: 'basic' }, null, 2)
    );

    spawnPyright();

    const rootUri = pathToFileURL(workspaceDir).href;
    ws.send(JSON.stringify({ jsonrpc: '2.0', id: requestId, result: { rootUri } }));
  }

  /**
   * Overwrite a single file in the workspace (called when the user saves
   * or the editor signals an update outside of LSP didChange).
   *
   * @param {number|string} requestId
   * @param {string} relativePath
   * @param {string} content
   */
  function handleUpdateFile(requestId, relativePath, content) {
    if (!workspaceDir) return;
    const absPath = path.join(workspaceDir, relativePath.replace(/^[/\\]/, ''));
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, 'utf8');
    ws.send(JSON.stringify({ jsonrpc: '2.0', id: requestId, result: null }));
  }

  // ─── Pyright process management ─────────────────────────────────────────

  /** Spawn pyright-langserver, wiring its stdio to this WebSocket session. */
  function spawnPyright() {
    // Prefer the locally installed binary (from lsp-bridge/node_modules/.bin)
    const localBin = path.join(__dirname, 'node_modules', '.bin');
    const env = {
      ...process.env,
      PATH: localBin + path.delimiter + (process.env.PATH || ''),
    };

    pyright = spawn('pyright-langserver', ['--stdio'], {
      shell: process.platform === 'win32', // required for .cmd wrappers on Windows
      env,
    });

    pyright.on('error', (err) => {
      console.error('[Pyright] Failed to start:', err.message);
      console.error('  → Run "npm install" inside the lsp-bridge directory.');
      ws.close();
    });

    // Pyright stderr is informational (not LSP traffic)
    pyright.stderr.on('data', (d) => console.error('[Pyright]', d.toString().trim()));

    // Pyright stdout → strip LSP Content-Length framing → send raw JSON to browser
    pyright.stdout.on('data', (chunk) => {
      stdoutBuffer += chunk.toString();
      let msg;
      while ((msg = extractNextMessage(stdoutBuffer)) !== null) {
        stdoutBuffer = msg.remaining;
        if (msg.json && ws.readyState === ws.OPEN) {
          ws.send(msg.json);
        }
      }
    });

    pyright.on('exit', (code) => {
      console.log(`[Pyright] Exited with code ${code}`);
      ws.close();
      cleanupWorkspace();
    });
  }

  // ─── WebSocket → Pyright ────────────────────────────────────────────────

  ws.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return; // ignore malformed messages
    }

    // Intercept our custom extension methods
    if (msg.method === 'workspace/syncFiles') {
      handleSyncFiles(msg.id, msg.params.files);
      return;
    }

    if (msg.method === 'workspace/updateFile') {
      handleUpdateFile(msg.id, msg.params.path, msg.params.content);
      return;
    }

    // Forward everything else to Pyright via stdin with Content-Length framing
    if (pyright?.stdin?.writable) {
      const json = JSON.stringify(msg);
      const frame = `Content-Length: ${Buffer.byteLength(json, 'utf8')}\r\n\r\n${json}`;
      pyright.stdin.write(frame);
    }
  });

  ws.on('close', () => {
    console.log('[DSX LSP Bridge] Client disconnected.');
    pyright?.kill();
    cleanupWorkspace();
  });

  ws.on('error', (err) => console.error('[DSX LSP Bridge] WS error:', err));

  // ─── Cleanup ─────────────────────────────────────────────────────────────

  function cleanupWorkspace() {
    if (!workspaceDir) return;
    try {
      fs.rmSync(workspaceDir, { recursive: true, force: true });
      console.log(`[DSX LSP Bridge] Cleaned up ${workspaceDir}`);
    } catch {
      // best-effort cleanup
    }
    workspaceDir = null;
  }
});

// ─── Helpers ───────────────────────────────────────────────────────────────

/**
 * Try to extract one complete LSP message from a buffered string.
 *
 * LSP messages are framed as:
 *   Content-Length: <N>\r\n
 *   \r\n
 *   <N bytes of JSON>
 *
 * @param {string} buffer
 * @returns {{ json: string, remaining: string } | null}
 */
function extractNextMessage(buffer) {
  const sep = buffer.indexOf('\r\n\r\n');
  if (sep === -1) return null;

  const header = buffer.slice(0, sep);
  const match = header.match(/Content-Length:\s*(\d+)/i);
  if (!match) {
    // Malformed header — skip past it
    return { json: null, remaining: buffer.slice(sep + 4) };
  }

  const len = parseInt(match[1], 10);
  const bodyStart = sep + 4;
  if (buffer.length < bodyStart + len) return null; // need more data

  return {
    json: buffer.slice(bodyStart, bodyStart + len),
    remaining: buffer.slice(bodyStart + len),
  };
}
