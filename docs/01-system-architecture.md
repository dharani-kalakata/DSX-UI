# Document 1 — Current System Architecture

> **Audience:** Complete beginners. No prior knowledge of React, Monaco, or LSP required.
> **Source:** Verified directly from the codebase. Nothing assumed.

---

## 1. What Is DSX?

DSX is a **browser-based code editor** — meaning you open it in a web browser and it looks and behaves like VS Code. You can:

- Open a folder from your computer and edit files inside it.
- Connect to a GitHub repository, browse its files, and edit them.
- Get intelligent Python autocomplete powered by **Pyright** — the same engine VS Code uses.
- Save files back to disk or push changes to GitHub.

The project is built with **React** (the user interface framework) and **Monaco Editor** (the same editor engine that powers VS Code). It runs entirely in the browser except for one optional helper service: the **LSP Bridge**, which enables the smart Python autocomplete.

---

## 2. High-Level Architecture

```
┌───────────────────────────────────────────────────────────────────────┐
│                         Your Browser (DSX)                            │
│                                                                       │
│   Landing Page          Editor Workspace                              │
│   ┌──────────┐          ┌─────────────────────────────────────────┐  │
│   │ Overview │          │ Toolbar: ← Back | DSX Editor | ⬤ Pyright │  │
│   │  Tab     │          ├──────────────┬──────────────────────────┤  │
│   ├──────────┤          │  File Tree   │  Editor Tabs              │  │
│   │ Strategy │──Open──► │  (25% width) │  ┌──────────────────────┐ │  │
│   │  Tab     │          │  📁 src/     │  │   Monaco Editor      │ │  │
│   └──────────┘          │  ▸ 📁 utils/ │  │   (code editing)     │ │  │
│                         │  [PY] app.py │  │                      │ │  │
│                         │              │  └──────────────────────┘ │  │
│                         ├──────────────┴──────────────────────────┤  │
│                         │  Git Panel: [repo URL] [token] Pull Push │  │
│                         └─────────────────────────────────────────┘  │
└──────────┬─────────────────────────────────────┬─────────────────────┘
           │                                     │
           │ HTTPS (GitHub REST API)             │ WebSocket  ws://localhost:3001
           ▼                                     ▼
     github.com/api                     LSP Bridge (Node.js)
                                                 │
                                                 │ stdin / stdout
                                                 ▼
                                         pyright-langserver
                                                 │
                                                 │ reads files
                                                 ▼
                                        /tmp/dsx-workspace-XYZ/
                                             my_module.py
                                             utils.py
                                             pyrightconfig.json
```

There are **three external connections** the browser makes:

| Connection | Direction | Purpose |
|---|---|---|
| **File System Access API** | Browser ↔ Local Disk | Read/write files on your computer |
| **GitHub REST API** | Browser → github.com | Fetch file trees and file contents |
| **LSP Bridge WebSocket** | Browser ↔ localhost:3001 | Python autocompletion via Pyright |

---

## 3. The Two-Screen Flow

DSX has exactly two "screens":

### Screen 1: Landing Page

The user sees two tabs — **Overview** (a welcome message) and **Strategy** (the project opener). The Strategy tab offers two choices:

- **Open Local Folder** — uses the browser's File System Access API to ask the user to pick a folder.
- **Fetch Repository** — accepts a GitHub URL like `owner/repo` or the full URL, optionally with a Personal Access Token (PAT) for private repos.

Once a project is opened, the app switches to Screen 2.

### Screen 2: Editor Workspace

This is the full IDE view. It has three visible regions:

1. **File Tree (left, 25% width)** — shows the folder structure with collapsible directories (▸/▾ arrows) and coloured file type badges (PY, JS, JSON, etc.).
2. **Monaco Editor (center, 75% width)** — the code editing area. Multiple files can be open as tabs.
3. **Git Panel (bottom bar)** — shows the repo URL, token input, and Pull/Push buttons.

A toolbar at the top shows the LSP status: `⬤ Pyright` (connected), `◌ LSP…` (connecting), or `⬤ LSP off` (bridge not running).

---

## 4. How Monaco Is Integrated

**Monaco Editor** is Microsoft's open-source code editor (the same one inside VS Code). DSX uses the `@monaco-editor/react` npm package, which wraps Monaco in a React component.

The key integration points are:

### Language Detection

When a file is opened, its extension is looked up in a map (`EXT_LANG_MAP` in `MonacoEditor.jsx`) to set the correct syntax highlighting language:
```
.py  → 'python'
.js  → 'javascript'
.json → 'json'
.md  → 'markdown'
... etc.
```

### Model Path

Monaco internally identifies each open document by a **URI** (a unique identifier, like a web address for a file). When LSP is active, DSX sets this URI to the real `file://` path on disk (e.g., `file:///tmp/dsx-workspace-abc/utils.py`). This ensures Monaco and Pyright are talking about the same file using the same name.

### Built-in Monaco Autocompletion

Monaco has built-in autocompletion for JavaScript/TypeScript. For Python, it has basic keyword completion built in. However, Monaco **does not know about your project's files** — it only understands the current file. This is where the LSP comes in.

---

## 5. The File Loading Flow

### Local Folder Path

```
User picks folder via browser dialog
        │
        ▼
fileSystemService.openLocalDirectory()
        → browser asks user for permission
        → returns FileSystemDirectoryHandle (an object, NOT a real path)
        │
        ▼
fileSystemService.buildFileTree(handle)
        → recursively iterates all entries in the folder
        → builds: [{ name, path, type:'directory'|'file', handle, children? }]
        │
        ▼
FileContext stores: fileTree, dirHandle, source='local'
        │
        ▼
App shows Editor Workspace
        │
        ▼
User clicks a file in the File Tree
        │
        ▼
fileSystemService.readFileContent(node.handle)
        → reads text content from the file
        │
        ▼
FileContext.openFile({ path, name, content, language, handle })
        → adds tab to openTabs
        → sets activeFile
        │
        ▼
MonacoEditor renders the file content
```

### GitHub Path

```
User enters: "owner/repo" or "https://github.com/owner/repo"
        │
        ▼
githubService.fetchRepoTree(owner, repo, 'main', token)
        → GET https://api.github.com/repos/{owner}/{repo}/git/trees/main?recursive=1
        → receives flat list of all file paths
        → buildTreeFromFlat() converts to nested structure
        │
        ▼
FileContext stores: fileTree, githubInfo, source='github'
        │
        ▼
App shows Editor Workspace
        │
        ▼
User clicks a file in the File Tree
        │
        ▼
githubService.fetchFileContent(owner, repo, path, branch, token)
        → GET https://api.github.com/repos/{owner}/{repo}/contents/{path}?ref=main
        │
        ▼
Monaco opens the file (same from here as local path)
```

---

## 6. How Autocomplete Works Today

### Without LSP Bridge (bridge not running)

Monaco has basic Python support: it completes keywords (`def`, `class`, `import`, `for`, etc.) and any identifiers visible in the current file. It does **not** know about other files in your project.

Example: if `utils.py` defines `class Calculator` and `main.py` imports it, typing `calc.` in `main.py` will **not** suggest `Calculator`'s methods — Monaco only sees `main.py`.

### With LSP Bridge (bridge running on localhost:3001)

When the bridge is running, the full Pyright language server is activated:

1. All `.py` files in your project (up to 60) are sent to the bridge.
2. The bridge writes them to a temporary folder on disk.
3. Pyright reads and analyses the **entire project** — understanding imports, class hierarchies, function signatures.
4. Now, typing `calc.` gives intelligent suggestions because Pyright knows `calc` is a `Calculator` instance from `utils.py`.

The toolbar indicator `⬤ Pyright` confirms the bridge is connected.

---

## 7. The LSP Bridge: Purpose and Communication

The **LSP Bridge** (`lsp-bridge/server.js`) is a small Node.js program that must be started separately with:

```bash
cd lsp-bridge
npm start
```

It serves one purpose: **making it possible for the browser to talk to Pyright**.

### Why Is a Bridge Needed?

Browsers cannot:
- Spawn native processes (like `pyright-langserver`).
- Read or write to arbitrary paths on the file system.
- Open `stdin`/`stdout` connections to programs.

The bridge solves all three problems:
- It runs as a Node.js process (which can do all of the above).
- It speaks **WebSocket** toward the browser (which the browser understands).
- It speaks **stdin/stdout JSON-RPC** toward Pyright (which Pyright understands).

### Communication Protocol

| Layer | Protocol | Format |
|---|---|---|
| Browser ↔ Bridge | WebSocket | Raw JSON messages |
| Bridge ↔ Pyright | stdin/stdout | JSON with `Content-Length:` header framing |

The bridge has one custom operation:
- `workspace/syncFiles` — receives all project file contents, writes them to a temp directory, spawns Pyright, and returns the workspace URI.

All other messages (LSP standard) pass through transparently.

### Lifecycle

```
Bridge starts → waits for WebSocket connections

Browser connects:
  Step 1: workspace/syncFiles { files: [...] }
          → bridge creates /tmp/dsx-workspace-XYZ/
          → writes all .py files to disk
          → spawns: pyright-langserver --stdio
          → responds: { rootUri: "file:///tmp/dsx-workspace-XYZ" }

  Step 2: LSP initialize { rootUri: ... }
          → forwarded to Pyright
          → Pyright responds: initialized

  Step 3: textDocument/didOpen, textDocument/completion, etc.
          → all forwarded to/from Pyright

Browser disconnects:
  → bridge kills Pyright process
  → bridge deletes /tmp/dsx-workspace-XYZ/
```

---

## 8. What Is Currently Not Implemented

| Feature | Status | Notes |
|---|---|---|
| **Save to local disk** | ✅ Works | Uses File System Access API `createWritable()` |
| **Fetch from GitHub** | ✅ Works | Via GitHub REST API |
| **Push to GitHub** | ⚠️ Placeholder | `pushToRepo()` exists but returns an error message |
| **Pull from GitHub** | ⚠️ Placeholder | `pullFromRepo()` exists but returns an error message |
| **Python cross-file autocomplete** | ✅ Works (with bridge) | Pyright via LSP Bridge |
| **Python single-file autocomplete** | ✅ Works | Monaco built-in (keywords only) |
| **Diagnostics (error squiggles)** | ✅ Works (with bridge) | Via `publishDiagnostics` notifications |
| **Hover documentation** | ✅ Works (with bridge) | Via `textDocument/hover` |
| **Authentication/login** | ❌ Not built | No user accounts |
| **Multi-user support** | ❌ Not built | Single-user local tool |
