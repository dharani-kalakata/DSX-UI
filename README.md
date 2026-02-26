# DSX — Decision Strategy Experience

A browser-based IDE for editing decision strategies, built with React and Monaco Editor.
Intended as a replacement for SADID. Provides a VS Code-like editing experience in the browser,
with support for opening local folders (via the File System Access API) or GitHub repositories,
Python syntax highlighting, and Pyright-powered cross-file autocompletion.

---

## Features

- Open local folders (Chrome/Edge) or GitHub repositories
- Collapsible file tree with file-type badges
- Monaco Editor with Python syntax highlighting
- Cross-file Python autocomplete via Pyright LSP
- Dirty file tracking and local file save
- GitHub token-based authentication for private repos
- Real-time diagnostics (errors/warnings underlined in editor)

---

## Prerequisites

| Requirement | Version | Notes |
|---|---|---|
| Node.js | 18 or later | https://nodejs.org |
| npm | 9 or later | Bundled with Node.js |
| Browser | Chrome or Edge | Firefox does not support the File System Access API |
| Python (optional) | 3.10+ | Only needed if you want Pyright to find a Python interpreter |

---

## Project Structure

```
DSX UI/
│
├── src/                           ← React source code
│   ├── main.jsx                   ← Entry point (mounts React)
│   ├── App.jsx                    ← Root component
│   ├── App.css                    ← Global button/form styles
│   ├── index.css                  ← CSS reset
│   │
│   ├── components/                ← React UI building blocks
│   │   ├── LandingPage/
│   │   │   ├── LandingPage.jsx    ← Tab container (Overview + Strategy)
│   │   │   ├── LandingPage.css
│   │   │   ├── OverviewTab.jsx    ← Welcome screen
│   │   │   └── StrategyTab.jsx    ← Project opener (local + GitHub)
│   │   │
│   │   ├── Editor/
│   │   │   ├── EditorLayout.jsx   ← Main workspace shell + LSP init
│   │   │   ├── EditorLayout.css
│   │   │   ├── MonacoEditor.jsx   ← Monaco wrapper + LSP hooks
│   │   │   └── EditorTabs.jsx     ← Tab bar for open files
│   │   │
│   │   ├── FileTree/
│   │   │   ├── FileTree.jsx       ← Tree container + header
│   │   │   ├── FileTreeItem.jsx   ← Single tree row (arrow + badge + name)
│   │   │   └── FileTree.css
│   │   │
│   │   └── GitPanel/
│   │       ├── GitPanel.jsx       ← Bottom toolbar (repo URL, token, Push/Pull)
│   │       └── GitPanel.css
│   │
│   ├── contexts/                  ← React global state
│   │   ├── FileContext.jsx        ← File tree, open tabs, active file, source
│   │   ├── GitContext.jsx         ← GitHub repo URL, token, push/pull state
│   │   └── LspContext.jsx         ← LSP client lifecycle, workspace URI
│   │
│   ├── services/                  ← Pure JS functions (no React)
│   │   ├── fileSystemService.js   ← Wraps File System Access API
│   │   ├── githubService.js       ← GitHub REST API calls
│   │   ├── lspClient.js           ← JSON-RPC 2.0 over WebSocket
│   │   └── monacoLspIntegration.js ← Monaco completion/hover/diagnostics providers
│   │
│   ├── utils/
│   │   └── fileIcons.js           ← File extension → badge color/label mapping
│   │
│   └── assets/                    ← Static images/icons (if any)
│
├── lsp-bridge/                    ← Separate Node.js process
│   ├── server.js                  ← WebSocket → Pyright bridge
│   └── package.json               ← Dependencies: ws, pyright
│
├── docs/                          ← Engineering documentation
│   ├── 01-system-architecture.md  ← Architecture, component diagram, feature status
│   ├── 02-codebase-explanation.md ← Folder structure, every module explained
│   ├── 03-user-flow.md            ← Step-by-step user journeys, data flow
│   └── 04-future-architecture.md  ← LSP options, SaaS model, migration path
│
├── public/                        ← Static assets (favicon, etc.)
│
├── index.html                     ← Single HTML page
├── package.json                   ← Frontend dependencies + scripts
├── package-lock.json              ← Dependency lock file
├── vite.config.js                 ← Build tool configuration
├── eslint.config.js               ← Code quality rules
├── .gitignore                     ← Git ignore rules
└── README.md                      ← This file
```

---

## First-Time Setup on a New Machine

### 1. Clone the repository

```bash
git clone https://github.com/YOUR_USERNAME/YOUR_REPO.git "DSX UI"
cd "DSX UI"
```

### 2. Install frontend dependencies

```bash
npm install
```

### 3. Install LSP bridge dependencies

```bash
cd lsp-bridge
npm install
cd ..
```

### 4. Start the application

You need two terminal windows (or use `concurrently` — see below).

**Terminal 1 — Frontend:**
```bash
npm run dev
```
Open your browser at: http://localhost:5173

**Terminal 2 — LSP Bridge:**
```bash
cd lsp-bridge
npm start
```
The bridge listens on: ws://localhost:3001

---

## Single-Command Startup (Recommended)

Install `concurrently` to run both processes with one command:

```bash
npm install --save-dev concurrently
```

Then add this script to `package.json`:

```json
"scripts": {
  "dev:all": "concurrently \"npm run dev\" \"npm --prefix lsp-bridge start\""
}
```

Run everything at once:

```bash
npm run dev:all
```

---

## Available Scripts

### Frontend (`/` directory)

| Command | Description |
|---|---|
| `npm run dev` | Start Vite dev server (hot reload) |
| `npm run build` | Build for production into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run ESLint |

### LSP Bridge (`/lsp-bridge` directory)

| Command | Description |
|---|---|
| `npm start` | Start the WebSocket → Pyright bridge on port 3001 |

---

## Environment Variables

DSX does not require any environment variables for basic operation. All configuration is done in the UI.

For GitHub integration:
- Enter your **Personal Access Token (PAT)** in the Git panel inside the editor.
- The token is stored **in-memory only** (never persisted to disk or localStorage).
- To generate a PAT: GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic).
- Required scopes: `repo` (for private repositories) or no scopes (for public repositories).

If you want to set defaults (optional), create a `.env` file in the project root:

```env
# .env (optional)
VITE_DEFAULT_GITHUB_BRANCH=main
```

Never commit `.env` files — they are listed in `.gitignore`.

---

## Troubleshooting

### "Open Local Folder" button is disabled
The File System Access API is only supported in Chromium-based browsers (Chrome, Edge).
Firefox and Safari do not support it. Use Chrome or Edge.

### Autocomplete not working / "⬤ LSP off" in toolbar
The LSP bridge is not running or failed to connect.
1. Check that you ran `npm start` in the `lsp-bridge/` directory.
2. Check the terminal for error messages.
3. Check that port 3001 is not blocked by a firewall.
4. The editor will still work without LSP — just without cross-file completions.

### GitHub fetch fails with 403 or rate limit error
Without a token, GitHub allows ~60 API requests per hour.
Enter a Personal Access Token in the Git panel to raise the limit to 5,000/hour.

### `pyright-langserver` not found
The Pyright binary is installed locally inside `lsp-bridge/node_modules/.bin/`.
Ensure you ran `npm install` inside the `lsp-bridge/` directory (not just the root).

### Port 3001 already in use
Another process is using port 3001. Find and kill it:
```bash
# Windows
netstat -ano | findstr :3001
# Then: taskkill /PID {PID} /F

# macOS/Linux
lsof -ti:3001 | xargs kill
```

### Build fails after `npm run build`
Run `npm install` again to ensure all dependencies are present.
If the error mentions ESLint, run `npm run lint` first to identify the issue.

---

## Documentation

Full engineering documentation is in the `docs/` folder:

| File | Contents |
|---|---|
| `docs/01-system-architecture.md` | How the system works, component diagram, feature status |
| `docs/02-codebase-explanation.md` | Folder structure, every module explained, function-level detail |
| `docs/03-user-flow.md` | Step-by-step flows: open folder, edit file, autocomplete, save, push |
| `docs/04-future-architecture.md` | LSP placement options, SaaS model, scaling, migration path |

---

## Technology Stack

| Layer | Technology |
|---|---|
| Build tool | Vite 7 |
| UI framework | React 19 |
| Editor | Monaco Editor (@monaco-editor/react) |
| Language server | Pyright (via lsp-bridge) |
| WebSocket server | ws (Node.js) |
| File access | File System Access API (browser native) |
| GitHub integration | GitHub REST API v3 |

