# Document 3 — User Flow (End-to-End)

> **Audience:** Beginners who want to understand what happens at every step.
> Every step below is verified against the actual codebase.

---

## Overview

There are six main user journeys in DSX:

1. Opening a local folder
2. Opening a GitHub project
3. Editing a file
4. Triggering autocomplete
5. Saving a file
6. Pushing changes to GitHub

Each journey is described as a sequence of steps, with notes on which part of the system handles each step.

---

## Journey 1 — Opening a Local Folder

**User action:** Clicks "Open Local Folder" button on the Strategy tab.

### Step-by-step

```
User clicks button
      ↓
StrategyTab.jsx → handleOpenLocal()
      ↓
fileSystemService.js → openLocalDirectory()
      ↓  [Browser shows native folder picker dialog]
      ↓  [User selects a folder]
      ↓  [Returns: FileSystemDirectoryHandle]
      ↓
fileSystemService.js → buildFileTree(dirHandle, '/')
      ↓  [Recursively scans every entry inside the folder]
      ↓  [For each file: { name, path, type: 'file', handle }]
      ↓  [For each folder: { name, path, type: 'directory', children: [...] }]
      ↓  [Sorts: directories first, then alphabetical]
      ↓  [Returns: nested FileNode array]
      ↓
FileContext.jsx → dispatch({ type: 'SET_FILE_TREE', payload: { tree, source: 'local' } })
FileContext.jsx → dispatch({ type: 'SET_DIR_HANDLE', payload: dirHandle })
      ↓
App.jsx → setView('editor')
      ↓
EditorLayout renders with file tree visible in the left panel
      ↓
EditorLayout.jsx → useEffect([fileTree]) fires
      ↓
collectPythonFiles(fileTree) → finds all .py nodes (max 60)
      ↓
readFileContent(node.handle) → reads each .py file's text content
      ↓
LspContext.jsx → initLsp(files) fires
      ↓
lspClient.js → connect() → opens ws://localhost:3001
      ↓
lsp-bridge/server.js → receives connection, waits for messages
      ↓
lspClient.js → syncWorkspace(files)
      ↓
lsp-bridge/server.js → handleSyncFiles()
      ↓  [Creates /tmp/dsx-workspace-abc123/]
      ↓  [Writes each .py file to disk at its relative path]
      ↓  [Writes pyrightconfig.json]
      ↓  [Spawns: pyright-langserver --stdio]
      ↓  [Returns: { rootUri: 'file:///tmp/dsx-workspace-abc123' }]
      ↓
lspClient.js → initialize(rootUri)
      ↓
lsp-bridge → forwards to Pyright → Pyright responds → bridge forwards back
      ↓
LspContext.jsx → setReady(true), setWorkspaceUri('file:///tmp/dsx-workspace-abc123')
      ↓
EditorLayout toolbar shows: ⬤ Pyright
```

**What the user sees:** The left panel fills with a collapsible file tree. The toolbar shows "⬤ Pyright" confirming LSP is connected.

**What happens if LSP bridge isn't running?** The `connect()` call fails with a WebSocket error. `LspContext` catches this, sets `error`, and `ready` stays `false`. The editor still works — just without Pyright autocomplete. The toolbar shows "⬤ LSP off".

---

## Journey 2 — Opening a GitHub Project

**User action:** Pastes a GitHub URL into the input on the Strategy tab, then clicks "Open GitHub Repo".

### Step-by-step

```
User pastes URL and clicks button
      ↓
StrategyTab.jsx → handleOpenGithub()
      ↓
GitContext.jsx → parseRepo(url) → extracts { owner, repo }
      ↓
githubService.js → fetchRepoTree(owner, repo, 'main', token)
      ↓  [GitHub API: GET /repos/{owner}/{repo}/git/trees/main?recursive=1]
      ↓  [Returns: flat array of { path, type, sha }]
      ↓
buildTreeFromFlat(flatItems)
      ↓  [Creates a Map: path → node]
      ↓  [For each item: creates FileNode, finds parent, attaches as child]
      ↓  [Sorts: directories first, alphabetical]
      ↓  [Returns: nested FileNode array]
      ↓
FileContext.jsx → dispatch SET_FILE_TREE (source: 'github')
FileContext.jsx → dispatch SET_GITHUB_INFO { owner, repo, branch, token }
      ↓
App.jsx → setView('editor')
      ↓
EditorLayout renders; left panel shows tree
      ↓
EditorLayout → LSP init fires (reads .py files via fetchFileContent)
      ↓
lsp-bridge → workspace synced → Pyright started
```

**Key difference from local:** GitHub nodes have no `handle` property. Content is fetched from the GitHub API on demand (when you click a file), not read from disk. The LSP bridge still writes the files to a temp folder on the server side for Pyright to analyze.

**Rate limits:** GitHub's unauthenticated API allows ~60 requests/hour. With a Personal Access Token (PAT) it's 5,000/hour. For large repos with many `.py` files the LSP init may hit rate limits without a token.

---

## Journey 3 — Editing a File

**User action:** Clicks a file in the left panel file tree.

### Step-by-step

```
User clicks a file row
      ↓
FileTreeItem.jsx → handleClick()
      ↓
[For local files]:
  fileSystemService.js → readFileContent(node.handle) → string
[For GitHub files]:
  githubService.js → fetchFileContent(owner, repo, path, branch, token) → string
      ↓
FileContext.jsx → dispatch OPEN_FILE { path, name, content, language, handle? }
      ↓  [If tab already open: just switches to it]
      ↓  [If new tab: appends to openTabs, sets activeFile]
      ↓
EditorTabs.jsx re-renders → new tab appears in tab bar
MonacoEditor.jsx re-renders → loads content for activeFile
      ↓
MonacoEditor → useEffect([tab.path]) fires
      ↓
LspContext.notifyFileOpen(path, content, language)
      ↓
lspClient.js → openFile(uri, languageId, content)
      ↓  [sends: textDocument/didOpen to Pyright via bridge]
      ↓
Pyright adds the file to its analysis set
      ↓
User types in Monaco editor
      ↓
MonacoEditor.jsx → handleChange(newContent)
      ↓
FileContext.dispatch UPDATE_FILE_CONTENT { path, content }
  ↓ immediately → updates openTabs[i].content and dirty: true
  ↓ also marks tab with ● in EditorTabs
      ↓
[After 400ms of no typing — debounce fires]:
LspContext.notifyFileChange(path, newContent)
      ↓
lspClient.js → changeFile(uri, newContent)
      ↓  [sends: textDocument/didChange with incremented version number]
      ↓
Pyright re-analyses the file
      ↓
Pyright sends: textDocument/publishDiagnostics
      ↓
bridge forwards → lspClient._onMessage
      ↓
monacoLspIntegration.js → onNotification handler
      ↓
monaco.editor.setModelMarkers(model, 'pyright', markers)
      ↓
Red/yellow underlines appear on errors/warnings in editor
```

**Why debounce?** Sending a `didChange` notification on every single keystroke would trigger Pyright to re-analyse after every character, wasting CPU. The 400ms delay means Pyright analyses once per "burst" of typing.

---

## Journey 4 — Autocomplete Triggers

**User action:** Typing a dot (`.`) after an object, or pressing `Ctrl+Space`.

### Step-by-step

```
User types: myObject.
      ↓
Monaco editor detects trigger character '.'
      ↓
Monaco calls: completionProvider.provideCompletionItems(model, position)
      ↓
[Registered by monacoLspIntegration.js]
      ↓
lspClient.getCompletions(model.uri, position)
      ↓  [URI: 'file:///tmp/dsx-workspace-abc123/src/main.py']
      ↓  [Position converted: lineNumber-1, column-1 (LSP is 0-based)]
      ↓
lsp-bridge → forwards to Pyright stdin
      ↓
Pyright looks up 'myObject' in its type graph
      ↓  [Has it been imported? From which file? What are its attributes?]
      ↓
Pyright returns: CompletionList { items: [...] }
      ↓
bridge forwards response → lspClient._onMessage → resolves Promise
      ↓
monacoLspIntegration.js → maps LSP items to Monaco items
  [LSP CompletionItemKind.Method (2) → Monaco CompletionItemKind.Method]
  [LSP CompletionItemKind.Property (10) → Monaco CompletionItemKind.Property]
      ↓
Monaco renders the autocomplete dropdown
      ↓
User sees: list of methods/properties for myObject
```

**Cross-file autocomplete — why it works:** When the LSP workspace was synced (`workspace/syncFiles`), ALL Python files were written to the temp directory. Pyright scans the entire directory at startup, building a full type graph of all classes, functions, and imports. When Pyright sees `from utils import MyClass` in one file, it has already read `utils.py` and knows exactly what `MyClass` contains. This is why autocomplete works across files — Pyright understands the whole project, not just the open file.

**Cross-file autocomplete — what it needs:** For this to work, the import path must be resolvable. If a file is not in the synced set (e.g., it's `.txt` or was excluded due to the 60-file limit), Pyright won't know about it. Only `.py` files are synced to the bridge.

---

## Journey 5 — Saving a File

**User action:** Presses `Ctrl+S` (or the Save button in the toolbar).

### Step-by-step

**For a local file:**
```
Ctrl+S detected by EditorLayout keydown listener
      ↓
EditorLayout.jsx → handleSave(activeFile)
      ↓
Find openTab where tab.path === activeFile
      ↓
[source === 'local']:
fileSystemService.js → writeFileContent(tab.handle, tab.content)
      ↓  [Creates a writable stream for the file]
      ↓  [Writes the full content string]
      ↓  [Closes the stream]
      ↓
FileContext.dispatch MARK_SAVED { path }
      ↓
tab.dirty → false
      ↓
● disappears from tab label in EditorTabs
```

**For a GitHub file:**
```
Ctrl+S detected
      ↓
EditorLayout.jsx → handleSave(activeFile)
      ↓
[source === 'github']:
FileContext.dispatch MARK_SAVED { path }
      ↓
● disappears from tab label
      ↓
[File is NOT pushed to GitHub yet — that's a separate action]
```

**Why not auto-push on save?** Git commit/push is an intentional action. Auto-pushing on every keystroke could overwrite remote history, break CI, or push broken code. The user decides when to push.

---

## Journey 6 — Pushing to GitHub

**User action:** Fills in repo URL and token in the Git panel, then clicks "Push".

### Step-by-step

```
User clicks Push button in GitPanel
      ↓
GitPanel.jsx → handlePush()
      ↓
Collect dirty files:
  openTabs.filter(t => t.dirty).map(t => ({ path: t.path, content: t.content }))
      ↓
GitContext.push(files, 'Update from DSX')
      ↓
githubService.js → pushToRepo(owner, repo, branch, token, files, message)
      ↓
⚠️ CURRENTLY A STUB:
  console.warn('Push not implemented')
  return { success: false, message: 'Not yet implemented' }
      ↓
GitContext.setMessage('Not yet implemented')
      ↓
GitPanel shows: "Not yet implemented"
```

**Why is push not implemented?** Pushing files to GitHub requires the GitHub Contents API, which pushes files one by one and requires the current file's SHA to update it. For multi-file commits it requires using the Git Trees API, which is more complex. This is planned but not yet built.

**What a real implementation would look like:**
1. For each dirty file: `GET /repos/{owner}/{repo}/contents/{path}` to get current SHA.
2. `PUT /repos/{owner}/{repo}/contents/{path}` with `{ message, content: base64(newContent), sha }`.
3. This creates one commit per file. For atomic multi-file commits, the Git Trees API would be used.

---

## Data Flow Summary Diagram

```
                        ┌─────────────────────────────────┐
                        │         Browser (React)          │
                        │                                  │
  User Input ──────────►│  LandingPage / StrategyTab       │
                        │          │                       │
  File Picker ─────────►│  fileSystemService               │◄── File System Access API
  GitHub URL ──────────►│  githubService                   │◄── GitHub REST API
                        │          │                       │
                        │   FileContext (tree, tabs)        │
                        │          │                       │
                        │   EditorLayout                   │
                        │   ├── FileTree (left panel)      │
                        │   ├── EditorTabs (top bar)       │
                        │   ├── MonacoEditor (centre)      │
                        │   └── GitPanel (bottom bar)      │
                        │          │                       │
                        │   LspContext / lspClient         │
                        └──────────│───────────────────────┘
                                   │ WebSocket ws://localhost:3001
                        ┌──────────▼───────────────────────┐
                        │       lsp-bridge (Node.js)        │
                        │                                  │
                        │  handleSyncFiles → writes .py    │
                        │  files to /tmp/dsx-workspace/    │
                        │                                  │
                        │  spawnPyright → stdio pipe       │
                        └──────────│───────────────────────┘
                                   │ stdin/stdout (LSP over stdio)
                        ┌──────────▼───────────────────────┐
                        │    pyright-langserver (binary)    │
                        │                                  │
                        │  Reads /tmp/dsx-workspace/       │
                        │  Builds type graph               │
                        │  Returns: completions, errors    │
                        └──────────────────────────────────┘
```
