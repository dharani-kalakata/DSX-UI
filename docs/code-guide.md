# DSX Code Guide — How the Code Works (Explained Simply)

> This guide walks through every significant source file in DSX, explains what it does, and why it was written that way. Aimed at someone new to React and web development.

---

## Table of Contents

1. [Project Structure](#project-structure)
2. [Entry Points](#entry-points)
3. [Services — the "workers"](#services)
4. [Contexts — the "memory"](#contexts)
5. [Components — the "screens"](#components)
6. [The LSP Bridge](#the-lsp-bridge)
7. [Data Flow Diagrams](#data-flow-diagrams)

---

## Project Structure

```
DSX UI/
├── src/
│   ├── utils/
│   │   └── fileIcons.js            ← maps file extensions to coloured badges
│   ├── services/
│   │   ├── fileSystemService.js    ← reads/writes local files via browser API
│   │   ├── githubService.js        ← talks to the GitHub REST API
│   │   ├── lspClient.js            ← sends LSP messages over WebSocket
│   │   └── monacoLspIntegration.js ← connects Monaco editor to the LSP client
│   ├── contexts/
│   │   ├── FileContext.jsx         ← global state: file tree, open tabs, active file
│   │   ├── GitContext.jsx          ← global state: repo URL, token, push/pull ops
│   │   └── LspContext.jsx          ← global state: LSP client lifecycle
│   ├── components/
│   │   ├── LandingPage/            ← the opening screen with tabs
│   │   ├── Editor/                 ← the main workspace (file tree + Monaco)
│   │   ├── FileTree/               ← left panel showing folder/file tree
│   │   └── GitPanel/               ← bottom bar for Git operations
│   ├── App.jsx                     ← root: switches between landing and editor
│   ├── App.css                     ← global button/form styles
│   └── index.css                   ← CSS reset and base styles
├── lsp-bridge/
│   ├── server.js                   ← Node.js WebSocket ↔ Pyright bridge
│   └── package.json
└── docs/
    ├── architecture-guide.md       ← you read this for "the big picture"
    └── code-guide.md               ← you are here
```

---

## Entry Points

### `index.html`
The single HTML page loaded by the browser. It has one `<div id="root">` — React fills this div with the entire app.

### `src/main.jsx`
```jsx
ReactDOM.createRoot(document.getElementById('root')).render(<App />)
```
This is the **boot sequence** — it tells React to take over the `#root` div and render the `App` component.

### `src/App.jsx`

```jsx
function App() {
  const [view, setView] = useState('landing');

  return (
    <FileProvider>
      <GitProvider>
        <LspProvider>
          {view === 'landing' ? <LandingPage /> : <EditorLayout />}
        </LspProvider>
      </GitProvider>
    </FileProvider>
  );
}
```

**Key concept: Providers**

The three `Provider` components (`FileProvider`, `GitProvider`, `LspProvider`) wrap the whole app. Think of each Provider as a **global variable store** — any component anywhere inside them can read or update that state. This is React's **Context API**.

**Why nest them?** Because `LspContext` might need to know about `FileContext` data (like file contents). Nesting ensures the innermost context can access the outer ones.

---

## Services

Services are plain JavaScript modules (no React). They do the actual work of talking to external systems.

---

### `src/utils/fileIcons.js`

**What it does:** Maps a filename to a `{ label, color }` pair for the coloured badge in the file tree.

```js
getFileIconInfo('my_module.py')  →  { label: 'PY', color: '#3572A5' }
getFileIconInfo('config.json')   →  { label: 'JSON', color: '#cbcb41' }
```

**How it works:**
1. Check `NAME_MAP` first (special overrides for specific filenames like `package.json`).
2. Extract the extension, look it up in `EXT_MAP`.
3. Fall back to the raw extension text in grey.

---

### `src/services/fileSystemService.js`

**What it does:** Uses the browser's **File System Access API** to open local directories and read/write files.

**Key concept: File System Access API**

This browser API (available in Chrome/Edge) lets a web page ask the user to grant access to a local folder. It returns a `FileSystemDirectoryHandle` — an object that represents the folder **without exposing the real path** (for security).

```js
// Ask user to pick a folder
const dirHandle = await window.showDirectoryPicker();

// Iterate all entries in the folder
for await (const [name, handle] of dirHandle.entries()) { ... }

// Read a file
const file = await fileHandle.getFile();
const text = await file.text();

// Write a file
const writable = await fileHandle.createWritable();
await writable.write(content);
await writable.close();
```

**Key functions:**

| Function | What It Does |
|---|---|
| `isFileSystemAccessSupported()` | Returns true only in Chrome/Edge |
| `openLocalDirectory()` | Prompts user to pick a folder; returns `dirHandle` |
| `buildFileTree(dirHandle)` | Recursively reads the folder into a nested array |
| `readFileContent(fileHandle)` | Returns the file's text content |
| `writeFileContent(fileHandle, content)` | Overwrites the file with new content |

---

### `src/services/githubService.js`

**What it does:** Calls the GitHub REST API to fetch a repo's file tree and individual file contents.

**Key concept: REST API**

A REST API is like a menu of URLs you can visit to get data. GitHub's API returns JSON:

```
GET https://api.github.com/repos/owner/repo/git/trees/main?recursive=1
→ { "tree": [{ "path": "src/main.py", "type": "blob", "sha": "abc..." }, ...] }
```

The API returns a **flat list** — all files regardless of depth. We convert this to a **nested tree** using `buildTreeFromFlat()`.

**Key functions:**

| Function | What It Does |
|---|---|
| `fetchRepoTree(owner, repo, branch, token)` | Gets all files in a repo as a nested tree |
| `fetchFileContent(owner, repo, path, branch, token)` | Gets the raw text of one file |
| `pushToRepo(...)` | Placeholder — will commit files via Git Data API |
| `pullFromRepo(...)` | Placeholder — will re-fetch latest file contents |

---

### `src/services/lspClient.js`

**What it does:** A minimal **JSON-RPC 2.0 client** over a browser WebSocket. Handles all the low-level communication with the LSP bridge.

**Key concept: JSON-RPC 2.0**

JSON-RPC is a simple protocol for calling remote functions over a network. Every message is a JSON object:

```json
// Request (from browser to bridge/Pyright)
{ "jsonrpc": "2.0", "id": 1, "method": "textDocument/completion", "params": {...} }

// Response (from Pyright back to browser)
{ "jsonrpc": "2.0", "id": 1, "result": [{ "label": "bar", "kind": 2 }] }

// Notification (one-way, no response)
{ "jsonrpc": "2.0", "method": "textDocument/didChange", "params": {...} }
```

The `id` field connects a response to its request. We store pending requests in a `Map<id, { resolve, reject }>` and call the right one when the response arrives.

**Key methods of `LspClient`:**

| Method | What It Does |
|---|---|
| `connect()` | Opens the WebSocket; returns a Promise |
| `syncWorkspace(files)` | Sends files to the bridge; gets back `rootUri` |
| `initialize(rootUri)` | Sends LSP `initialize` + `initialized` handshake |
| `openFile(uri, langId, content)` | Sends `textDocument/didOpen` |
| `changeFile(uri, content)` | Sends `textDocument/didChange` (full content) |
| `getCompletions(uri, position)` | Sends `textDocument/completion`; returns item array |
| `getHover(uri, position)` | Sends `textDocument/hover`; returns hover info |
| `onNotification(method, handler)` | Subscribe to server-initiated messages |

---

### `src/services/monacoLspIntegration.js`

**What it does:** Registers Monaco language providers that **proxy** to the LSP client.

**Key concept: Monaco Providers**

Monaco's built-in autocomplete knows JavaScript/TypeScript well but knows Python only at a surface level (no cross-file). You can **extend** Monaco by registering a provider:

```js
monaco.languages.registerCompletionItemProvider('python', {
  provideCompletionItems(model, position) {
    // Called every time the user triggers a completion
    // We forward this to Pyright and return the results
  }
});
```

The integration registers three providers:

1. **Completion provider** — forwards `textDocument/completion` to Pyright, converts the results to Monaco's format.
2. **Hover provider** — forwards `textDocument/hover`, shows type info in a tooltip.
3. **Diagnostics listener** — listens for `textDocument/publishDiagnostics` from Pyright and draws squiggly underlines using `monaco.editor.setModelMarkers`.

**Why `_registeredLanguages` is module-level:**

```js
const _registeredLanguages = new Set();

export function registerLspProviders(monacoApi, lspClient) {
  if (_registeredLanguages.has('python')) return; // don't register twice
  _registeredLanguages.add('python');
  ...
}
```

Monaco providers are **global** (not per-editor-instance). Calling `register...Provider` twice would give double suggestions. The module-level Set ensures we only register once even if the component re-renders.

---

## Contexts

Contexts are React's built-in global state system. Each context is a Provider + a custom Hook.

```
Provider  →  wraps part of the component tree, holds state
Hook      →  any component inside the Provider calls this to read/update state
```

---

### `src/contexts/FileContext.jsx`

**What it does:** Stores everything related to the open project and tabs.

**State shape:**
```js
{
  fileTree: [],       // nested array of FileNode objects
  openTabs: [],       // [{ path, name, content, language, handle, dirty }]
  activeFile: null,   // path string of the tab currently shown
  source: null,       // 'local' | 'github'
  dirHandle: null,    // FileSystemDirectoryHandle (local projects only)
  githubInfo: null,   // { owner, repo, branch, token } (GitHub projects only)
}
```

**Key actions:**

| Action | What Happens |
|---|---|
| `setFileTree(tree, source)` | Stores the tree; sets `source` to 'local' or 'github' |
| `openFile(file)` | Adds a new tab (if not open) and makes it active |
| `closeTab(path)` | Removes a tab; switches active to the next open one |
| `updateFileContent(path, content)` | Updates tab content + sets `dirty = true` |
| `markSaved(path)` | Clears the `dirty` flag after a successful save |

**Why `useReducer` instead of `useState`?**

The tab management logic (open, close, switch, update) has many interdependent pieces. `useReducer` keeps all that logic in one place (`fileReducer`) rather than scattered across multiple `useState` calls. Think of the reducer as a single "command handler" for all file operations.

---

### `src/contexts/GitContext.jsx`

**What it does:** Holds the GitHub repo URL, token, loading state, and orchestrates push/pull.

**State:**
- `repoUrl` — what the user typed in the Git panel
- `token` — optional PAT for private repos
- `loading` — true while a push/pull is in progress
- `message` — last status message shown in the Git panel

**Key logic — `parseRepo`:**
```js
"https://github.com/octocat/hello-world"  →  { owner: "octocat", repo: "hello-world" }
"octocat/hello-world"                      →  { owner: "octocat", repo: "hello-world" }
```
Uses a regex to handle both URL and shorthand formats.

---

### `src/contexts/LspContext.jsx`

**What it does:** Manages the entire LSP client lifecycle — from connecting to the bridge, through syncing files, to the LSP handshake.

**State:**
- `ready` — true once `initialized` completes successfully
- `error` — error message if the bridge isn't running
- `workspaceUri` — the `file://` root URI returned by the bridge (e.g. `file:///tmp/dsx-workspace-abc`)

**Key logic — `getFileUri`:**
```js
getFileUri("src/utils.py")
// → "file:///tmp/dsx-workspace-abc/src/utils.py"
```
This is used by `MonacoEditor` to set the Monaco model's `path` prop. By making the Monaco model URI match the actual file path on disk, the LSP's completion requests contain the right `uri` field that Pyright understands.

**Why pass `files` to `initLsp`?**

Pyright needs to read all project files to do cross-file analysis. If you only open one file, Pyright only knows about that file. By syncing **all Python files upfront**, Pyright builds a complete project model. When you then open `main.py` and type `foo.`, Pyright already knows everything in `utils.py`.

---

## Components

### `src/components/LandingPage/`

| File | Role |
|---|---|
| `LandingPage.jsx` | Tab container with "Overview" and "Strategy" tabs |
| `OverviewTab.jsx` | Static welcome text, no logic |
| `StrategyTab.jsx` | Two options: open local folder OR fetch GitHub repo |

**StrategyTab flow:**
```
User clicks "Open Local Folder"
    → calls openLocalDirectory() (File System Access API)
    → calls buildFileTree(handle) to get the tree
    → stores in FileContext via setFileTree + setDirHandle
    → calls onOpenEditor() → App switches to EditorLayout

User clicks "Fetch Repository"
    → calls fetchRepoTree(owner, repo) (GitHub API)
    → stores in FileContext via setFileTree + setGithubInfo
    → calls onOpenEditor() → App switches to EditorLayout
```

---

### `src/components/FileTree/`

| File | Role |
|---|---|
| `FileTree.jsx` | Renders the "EXPLORER" header and the top-level list |
| `FileTreeItem.jsx` | One row in the tree (file or directory) |
| `fileIcons.js` | Provides colored badges for file types |

**FileTreeItem rendering:**
```
Directory row:  [▸] [📁] folder-name
                [▾] [📂] folder-name  (when expanded)
                    └─ [child rows indented by 14px per depth level]

File row:       [  ] [PY] my_module.py
                [  ] [JS] index.js
```

- The `▸`/`▾` arrow is a simple character; it flips when you click the row.
- The `[  ]` (invisible arrow column) is always there for files so that file names align with folder names.
- `FileBadge` is an internal sub-component inside `FileTreeItem.jsx` — it renders the coloured label span.

**When you click a file:**
1. `readFileContent(node.handle)` (local) or `fetchFileContent(...)` (GitHub) is called.
2. Result passed to `openFile(...)` from `FileContext`.
3. `FileContext` adds a new tab; Monaco switches to it.

---

### `src/components/Editor/`

| File | Role |
|---|---|
| `EditorLayout.jsx` | Layout shell, LSP init, save handler |
| `MonacoEditor.jsx` | Monaco wrapper with LSP hooks |
| `EditorTabs.jsx` | Tab bar showing open files |

#### `EditorLayout.jsx` — LSP initialisation

```js
useEffect(() => {
  if (!fileTree.length) return;

  async function startLsp() {
    const pyNodes = collectPythonFiles(fileTree).slice(0, 60);
    // For local: read all .py file contents using handles
    // For GitHub: fetch all .py file contents from API
    if (files.length > 0) initLsp(files);
  }

  startLsp();
}, [fileTree]);
```

This runs once when the file tree first loads. It collects all Python files, reads their content, and kicks off the LSP startup sequence.

#### `MonacoEditor.jsx` — LSP hooks

```js
// Register providers once when both Monaco and LSP are ready
useEffect(() => {
  if (!ready || !monacoRef.current) return;
  registerLspProviders(monacoRef.current, getClient());
}, [ready]);

// Send didOpen when the active file changes
useEffect(() => {
  if (!tab || !ready || tab.path === lastOpenedPath.current) return;
  lastOpenedPath.current = tab.path;
  notifyFileOpen(tab.path, tab.content, tab.language);
}, [tab?.path, ready]);

// Debounced didChange
const handleChange = (value) => {
  updateFileContent(tab.path, value);  // update React state immediately
  clearTimeout(timer);
  timer = setTimeout(() => notifyFileChange(tab.path, value), 400); // LSP after 400ms
};
```

**Why debounce `didChange`?**

If we sent a `textDocument/didChange` on every single keystroke, Pyright would re-analyse the file hundreds of times per second. A 400ms debounce means: "wait until the user has stopped typing for 400ms, then tell Pyright". This keeps the LSP responsive without overloading it.

**Why set `path={getFileUri(tab.path)}`?**

Monaco creates one internal model per unique `path`. The model's URI becomes `model.uri.toString()`. When the completion provider fires, it passes this URI to `lspClient.getCompletions(model.uri.toString(), ...)`. Pyright only knows about files with `file://` URIs matching its temp workspace. By setting `path` to the real `file://` URI, we ensure Monaco and Pyright speak the same "file name language".

---

### `src/components/GitPanel/GitPanel.jsx`

A simple footer bar with inputs and buttons. Uses `useGitContext()` to call `push()` and `pull()`. Collects dirty (modified) tabs and passes their content to `push()`.

---

## The LSP Bridge

### `lsp-bridge/server.js`

This Node.js script is the bridge between the browser and Pyright. Run it separately with `node server.js`.

**Connection lifecycle:**

```
WebSocket connection opens
    ↓
Browser sends:  workspace/syncFiles  { files: [...] }
    ↓
Bridge: mkdtemp → write files → spawn pyright-langserver --stdio
    ↓
Bridge replies:  { rootUri: "file:///tmp/dsx-workspace-abc" }
    ↓
Browser sends LSP messages (initialize, didOpen, completion, ...)
    ↓                                               ↑
Bridge forwards to Pyright stdin ────────────────────
    ↓
Pyright responds on stdout (with Content-Length framing)
    ↓
Bridge strips framing → sends raw JSON to browser via WebSocket
    ↓
WebSocket closes
    ↓
Bridge kills Pyright process → deletes temp directory
```

**The Content-Length protocol:**

Over `stdio`, LSP messages are framed with a header so the receiver knows exactly how many bytes to read:

```
Content-Length: 73\r\n
\r\n
{"jsonrpc":"2.0","id":1,"method":"initialized","params":{}}
```

Over WebSocket, each message is already a discrete frame — no headers needed. The bridge strips the header going Pyright→browser and adds the header going browser→Pyright.

The `extractNextMessage(buffer)` function handles partial messages (if the OS delivers a TCP packet mid-message) by buffering until a complete `Content-Length` worth of bytes has arrived.

---

## Data Flow Diagrams

### Opening a Local Project

```
User clicks "Open Local Folder"
    │
    ▼
fileSystemService.openLocalDirectory()
    → browser shows native folder picker
    │
    ▼
fileSystemService.buildFileTree(dirHandle)
    → recursively iterates directory entries
    → returns nested array: [{ name, path, type, children?, handle }]
    │
    ▼
FileContext.setFileTree(tree, 'local')
FileContext.setDirHandle(dirHandle)
    │
    ▼
App.setView('editor')
    │
    ▼
EditorLayout mounts
    │
    ▼
EditorLayout useEffect: collectPythonFiles(tree) → readFileContent for each
    │
    ▼
LspContext.initLsp(files)
    → LspClient.connect() → WebSocket handshake
    → LspClient.syncWorkspace(files) → bridge writes files to /tmp/...
    → LspClient.initialize(rootUri)
    → lspContext.ready = true
    │
    ▼
MonacoEditor useEffect: registerLspProviders(monaco, client)
    → Pyright completions now active ✓
```

### Getting a Cross-File Completion

```
utils.py:  class Calculator:
               def add(self, a, b): return a + b

main.py:   from utils import Calculator
           calc = Calculator()
           calc.   ← user types this and waits
    │
    ▼
Monaco triggers CompletionItemProvider.provideCompletionItems(model, position)
    │
    ▼
lspClient.getCompletions("file:///tmp/.../main.py", { line: 2, character: 4 })
    → WebSocket → bridge → Pyright stdin
    │
    ▼
Pyright analyses main.py + utils.py (already on disk in temp dir)
    → resolves: calc is Calculator
    → Calculator.add is a method with params (a, b)
    │
    ▼
Pyright responds: [{ label: "add", kind: 2, detail: "(method) add(a, b)" }]
    → Pyright stdout → bridge → WebSocket → browser
    │
    ▼
lspClient Promise resolves with the items array
    │
    ▼
monacoLspIntegration converts LSP kinds → Monaco kinds
    │
    ▼
Monaco shows dropdown: add (method) ✓
```
