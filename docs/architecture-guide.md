# DSX Architecture Guide — For Complete Beginners

> This guide explains how DSX works at a high level: what it does, how Git integration works, and how the Python language server gives you cross-file autocompletion. No prior knowledge assumed.

---

## What Is DSX?

DSX (Decision Strategy Experience) is a **web-based code editor** — like VS Code, but running entirely in your browser. You can:

- Open a folder from your computer and edit files directly.
- Pull a project from GitHub, browse and edit the code, then push changes back.
- Get smart Python autocompletion across all files in your project (powered by Pyright).

---

## The Big Picture

```
┌─────────────────────────────────────────────────────────┐
│                    Your Browser (DSX)                   │
│                                                         │
│  Landing Page ──► Editor Layout                         │
│                    ├── File Tree (left 25%)             │
│                    ├── Monaco Editor (centre)           │
│                    └── Git Panel (bottom bar)           │
└────────────┬────────────────────────┬───────────────────┘
             │ GitHub REST API        │ WebSocket (port 3001)
             ▼                        ▼
       github.com/api         LSP Bridge (Node.js)
                                       │ stdin/stdout
                                       ▼
                               pyright-langserver
```

There are **three external connections**:

| Connection | What It Does |
|---|---|
| **File System Access API** | Reads/writes files on your local disk (Chrome/Edge only) |
| **GitHub REST API** | Fetches file trees and file contents from github.com |
| **LSP Bridge WebSocket** | Sends your code to Pyright for smart Python analysis |

---

## Part 1: Git — Version Control Made Simple

### What Is Git?

Think of Git like a "save history" system for your code. Every time you *commit* (save a snapshot), Git records what changed, who changed it, and when. You can go back to any snapshot at any time.

**GitHub** is a website that stores your Git history in the cloud so you can share it with others and access it from anywhere.

### Key Git Concepts

| Term | Plain English |
|---|---|
| **Repository (repo)** | A folder whose entire history is tracked by Git |
| **Branch** | A parallel version of the code (like a draft copy) |
| **Commit** | A saved snapshot with a description |
| **Pull** | Download the latest commits from GitHub to your machine |
| **Push** | Upload your new commits to GitHub |
| **Clone** | Download a copy of a repository for the first time |

### How the Git Flow Works in DSX

#### Opening a GitHub Repo

```
You type:  github.com/owner/repo  (or just  owner/repo)
                │
                ▼
DSX calls:  GET /repos/{owner}/{repo}/git/trees/main?recursive=1
                │
                ▼
GitHub returns: flat list of all file paths + SHA hashes
                │
                ▼
DSX builds a nested tree and displays it in the File Tree panel
```

When you click a file in the tree:

```
DSX calls:  GET /repos/{owner}/{repo}/contents/{path}?ref=main
                │
                ▼
GitHub returns: raw file content
                │
                ▼
Monaco Editor opens the file in a new tab
```

#### Editing a File

You type in Monaco. Changes are stored **only in your browser's memory** (in React state) — nothing is written to disk or GitHub yet. The tab shows a `●` dot to indicate unsaved changes.

#### Pushing Changes to GitHub

```
You click: ⬆ Push
               │
               ▼  (currently a placeholder — full implementation in Phase 2)
DSX would: POST to GitHub Git Data API
               │   1. Create blob objects (one per changed file)
               │   2. Create a new tree object
               │   3. Create a commit object
               │   4. Update the branch reference
               ▼
GitHub stores the new commit; everyone can now pull your changes
```

> **Note:** The Push/Pull buttons are connected to the GitHub API service (`githubService.js`). For private repos you need a Personal Access Token (PAT). The token is entered in the Git panel and sent in the `Authorization: Bearer <token>` header.

#### Pulling Changes from GitHub

```
You click: ⬇ Pull
               │
               ▼  (currently a placeholder — full implementation in Phase 2)
DSX would: Re-fetch all file contents for open tabs from GitHub
               │
               ▼
Monaco Editor models are updated with the latest content
```

#### The Full Git Loop

```
            ┌──────────────────────────────────────┐
            │            GitHub (cloud)             │
            └──────────┬───────────────▲────────────┘
                       │ Pull          │ Push
                       ▼               │
            ┌──────────────────────────────────────┐
            │           DSX Editor (browser)       │
            │                                      │
            │  Open file → Edit → Save → Push      │
            └──────────────────────────────────────┘
```

---

## Part 2: The Language Server — How Autocomplete Works

### What Is Autocomplete?

When you type `my_object.` in VS Code and it shows you all available methods — that is autocomplete. To offer this, the editor needs to **understand your code**: which classes exist, what methods they have, what parameters they accept.

For simple, single-file cases the editor can figure this out by scanning the current file. But when you split your code across many files (e.g., `utils.py` defines `class Processor`, and `main.py` imports it), the editor needs to read **all** the files to know what `Processor` can do.

### What Is a Language Server?

A **Language Server** is a separate program that is an expert in one programming language. It reads all your project files, builds a complete understanding of the code, and answers questions like:

- "What methods does this object have?"
- "Is this variable name spelled correctly?"
- "What does this function return?"

The benefit: **the same language server works with any editor** (VS Code, Vim, Emacs, your own browser editor) because they all communicate using the same standard protocol.

### What Is the Language Server Protocol (LSP)?

LSP is the **contract** (API specification) that defines how an editor and a language server talk to each other. It was invented by Microsoft and is now an open standard.

Think of it like a restaurant menu — both the editor (customer) and the language server (kitchen) understand the same list of requests:

| LSP Request (editor → server) | What It Means |
|---|---|
| `initialize` | "Hello, here's my project root" |
| `textDocument/didOpen` | "User opened this file" |
| `textDocument/didChange` | "User just typed something" |
| `textDocument/completion` | "What should I suggest here?" |
| `textDocument/hover` | "What does this thing do?" |

| LSP Notification (server → editor) | What It Means |
|---|---|
| `textDocument/publishDiagnostics` | "I found errors/warnings in this file" |

All messages are in **JSON-RPC 2.0** format — just JSON objects sent over a connection.

### What Is Pyright?

**Pyright** is Microsoft's Python language server — the same one that powers Python IntelliSense in VS Code. It:

- Reads your entire Python project
- Understands imports between files
- Infers types even without explicit type annotations
- Reports errors before you run the code

### Where Does Pyright Run?

Pyright is a **Node.js program** that runs on your computer (not in the browser). It reads files from your local disk and communicates over `stdin`/`stdout` using the LSP protocol.

Because browsers cannot spawn processes or read stdin/stdout, we need a **bridge**.

### The LSP Bridge

The bridge is a small Node.js server (`lsp-bridge/server.js`) that sits between the browser and Pyright:

```
Browser (DSX Monaco Editor)
        │
        │  WebSocket  (ws://localhost:3001)
        │
        ▼
LSP Bridge (Node.js — lsp-bridge/server.js)
        │
        │  stdin / stdout
        │
        ▼
pyright-langserver
        │
        │  Reads files from disk
        ▼
/tmp/dsx-workspace-abc/   ← Temporary directory
    ├── my_module.py
    ├── utils.py
    └── main.py
```

### Step-by-Step LSP Flow

Here is exactly what happens from the moment you open a Python project to when you get a cross-file completion:

```
Step 1 — You open a folder or GitHub repo
    └─► DSX reads all .py files in the project

Step 2 — DSX sends files to the bridge
    └─► Custom message: workspace/syncFiles
        { files: [{ path: "utils.py", content: "class Foo:..." }, ...] }

Step 3 — Bridge writes files to a temp directory
    └─► /tmp/dsx-workspace-abc/utils.py  ← real file on disk
        /tmp/dsx-workspace-abc/main.py
        /tmp/dsx-workspace-abc/pyrightconfig.json

Step 4 — Bridge spawns Pyright
    └─► pyright-langserver --stdio
        Pyright now has access to all your project files

Step 5 — Bridge replies with workspace root URI
    └─► { rootUri: "file:///tmp/dsx-workspace-abc" }

Step 6 — DSX sends LSP initialize
    └─► { method: "initialize", params: { rootUri: "file:///tmp/dsx-workspace-abc", ... } }
        Pyright responds: initialized ✓

Step 7 — You click a .py file in the file tree
    └─► DSX sends: textDocument/didOpen
        { uri: "file:///tmp/dsx-workspace-abc/main.py", text: "from utils import Foo\nfoo = Foo()\nfoo." }
        Pyright starts tracking this file

Step 8 — You type "foo." and press Ctrl+Space (or just wait)
    └─► DSX sends: textDocument/completion
        { uri: "..../main.py", position: { line: 2, character: 4 } }

Step 9 — Pyright responds with cross-file suggestions
    └─► [{ label: "bar", detail: "(method) Foo.bar() -> None" }, ...]
        Because Pyright read utils.py and knows Foo has a method called bar!

Step 10 — Monaco shows the suggestions in the dropdown ✓
```

### Why Does This Enable Cross-File Completions?

Without the bridge, Monaco only knows about the file currently open. It uses **basic pattern matching** within the file.

With Pyright, the language server:
1. Reads `utils.py` → finds `class Foo` with method `bar`
2. Reads `main.py` → sees `from utils import Foo`
3. When you type `foo.` in `main.py` → Pyright knows `foo` is of type `Foo` → suggests `bar`

This is **type-aware, cross-file intelligence** — exactly the same as VS Code.

---

## Part 3: Full Architecture Summary

```
┌──────────────────────────────────────────────────────────────────┐
│                      BROWSER (DSX React App)                     │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │ App.jsx  (root, holds state providers)                  │    │
│  │  ├── FileProvider  — tracks open files, file tree       │    │
│  │  ├── GitProvider   — tracks repo URL, push/pull state   │    │
│  │  └── LspProvider   — manages LSP client lifecycle       │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
│  Landing Page                  Editor Layout                     │
│  ├── Overview Tab              ├── File Tree (25% width)         │
│  └── Strategy Tab              │   └── FileTreeItem (arrows+badges)│
│      ├── Open Local Folder     ├── Monaco Editor (75% width)     │
│      └── Fetch GitHub Repo     │   └── LSP providers registered  │
│                                └── Git Panel (footer)            │
│                                                                  │
│  Services Layer                                                  │
│  ├── fileSystemService.js  (File System Access API)              │
│  ├── githubService.js      (GitHub REST API calls)               │
│  ├── lspClient.js          (WebSocket JSON-RPC client)           │
│  └── monacoLspIntegration.js (Monaco ↔ LSP wiring)             │
└──────────────────────────────────────────────────────────────────┘
         │                              │
         │ HTTPS                        │ WebSocket
         ▼                              ▼
   github.com/api              lsp-bridge/server.js (Node.js)
                                         │
                                         │ stdin/stdout
                                         ▼
                                 pyright-langserver
                                         │
                                         │ reads/writes
                                         ▼
                                /tmp/dsx-workspace-xxx/
```

---

## How to Run DSX

### Start the Frontend

```bash
cd "DSX UI"
npm run dev
# Opens at http://localhost:5173
```

### Start the LSP Bridge (optional — needed for Python autocompletion)

In a **second terminal**:

```bash
cd "DSX UI/lsp-bridge"
npm start
# Bridge listens on ws://localhost:3001
```

The frontend works perfectly without the bridge — you just won't get cross-file Python completions. When the bridge is not running, the status indicator in the toolbar shows `⬤ LSP off`.

---

## Frequently Asked Questions

**Q: Why doesn't the Push button work yet?**

A: Pushing to GitHub via the browser requires the GitHub Git Data API — creating blobs, trees, and commits via multiple API calls. The architecture is in place; it will be completed in Phase 2 with backend support.

**Q: Why does the File System Access API only work in Chrome/Edge?**

A: The File System Access API is a relatively new browser standard that Firefox has not yet implemented. The app detects this and disables the local folder button on unsupported browsers.

**Q: Does Pyright send my code anywhere?**

A: No. Pyright runs entirely on your local machine. The LSP bridge writes files to a temporary directory on your computer and spawns Pyright locally. Your code never leaves your machine via the LSP pathway.

**Q: What happens to the temporary files when I close the editor?**

A: When you navigate back to the landing page, `EditorLayout` unmounts, which calls `disconnect()` in the `LspContext`. The bridge receives the WebSocket close event and deletes the temporary directory with `fs.rmSync`.
