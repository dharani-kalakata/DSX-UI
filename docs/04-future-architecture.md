# Document 4 — Future Architecture & Decisions

> **Audience:** Engineers and decision-makers planning the next phase of DSX.
> This document captures the product owner's architectural thoughts and expands on tradeoffs.

---

## 1. Background: What We Have Today

DSX currently runs entirely in the browser. The only server-side component is the LSP bridge, which runs locally on the developer's own machine. This is a "local-first" architecture.

```
User's Machine:
  Browser (React app) ← serves files from browser memory
  Node.js LSP bridge  ← runs on localhost:3001
  Pyright             ← spawned by the bridge
```

This works well for a single developer using their own machine, but it has limits as DSX grows into a shared tool.

---

## 2. The User's Architectural Thoughts (Documented)

### Thought 1 — Keep LSP in the Frontend (Current Approach Extended)

**Premise:** Users open files locally from their own machine. The file content already exists in the browser. Why upload everything to a server just to run a language server?

**Arguments for:**
- Zero network latency for file access — files are already in browser memory.
- No server cost for LSP compute.
- Privacy — user code never leaves their machine.
- Isolation — each user's LSP instance is completely independent.
- Works offline.

**Arguments against:**
- The browser cannot run Pyright natively (Pyright is Node.js, not browser-compatible).
- Requires the user to separately run the `lsp-bridge` Node.js server on their machine.
- This is a developer-experience problem: users must run two commands (`npm run dev` AND `cd lsp-bridge && npm start`).
- If DSX is shipped as a hosted web app (not a local tool), users can't run Node processes.

**When this works:** When DSX is used as a local developer tool (like VS Code), not a hosted SaaS product.

---

### Thought 2 — Future SaaS Architecture (Central Repository Model)

**Premise:** In the future, DSX may become a hosted web application where:
- A central strategy repository is the source of truth.
- Users log in and see their assigned strategies.
- When a user opens a strategy, a personal copy (clone) is created.
- Each user gets an isolated workspace with their own files.
- Users edit, then commit/push back to the central repo.
- DSX provides a VS Code-like experience in the browser without installing anything.

This is sometimes called a "cloud IDE" model (similar to GitHub Codespaces, Gitpod, or StackBlitz).

```
Central Git Repository
        │
        ▼
User opens DSX → Server clones repo per user → User edits
        │
        ▼
User pushes → Server commits to Git on user's behalf → Central repo updated
```

At this point, the LSP architecture changes fundamentally:
- Files are no longer on the user's local machine — they live on a server.
- The browser cannot read them directly.
- LSP must run where the files are (on the server).

---

## 3. Three LSP Architecture Options

### Option A — Frontend LSP (Current)

```
Browser → WebSocket → lsp-bridge (localhost) → Pyright
```

The bridge runs on the user's local machine alongside the browser.

**Pros:**
- Zero latency for WebSocket (localhost).
- No server infrastructure required.
- Private — code stays on user's machine.
- Simple to reason about (one user = one bridge = one Pyright).

**Cons:**
- Requires Node.js installed on every user's machine.
- Users must manually start the bridge.
- Not viable for a pure web app (hosted SaaS).
- Cannot support users who don't have Node.js installed.

**Best for:** Developer tools distributed as a local installation (like an Electron app or a CLI that bundles everything).

---

### Option B — Backend LSP (Future SaaS)

```
Browser → HTTPS/WebSocket → Server → Pyright (per user or shared)
```

The LSP bridge runs on a server. Files are stored on the server (or fetched from Git on demand).

**Pros:**
- Users need only a browser — nothing to install.
- Works for all users regardless of their machine.
- LSP has access to all project files without upload.
- Enables collaborative features (multiple users, shared sessions).

**Cons:**
- Server cost: each active user needs a Pyright process (Pyright uses ~100–300MB RAM).
- Latency: WebSocket goes to a remote server instead of localhost (adds 20–100ms per request).
- Security: user code lives on the server — requires proper isolation (containers or VMs).
- Complexity: session management, Pyright lifecycle per user, cleanup on disconnect.

**Scalability concern:** If 100 users are editing simultaneously, the server needs 100 Pyright processes. This is manageable with containers (Docker, Kubernetes) but requires careful design.

**Best for:** Hosted SaaS products where users should not need to install anything.

---

### Option C — Hybrid LSP

```
Browser → try localhost bridge first
       → fall back to remote bridge if local not available
```

The app tries to connect to `ws://localhost:3001` first. If that fails (bridge not running), it falls back to a hosted bridge URL.

**Pros:**
- Best of both worlds: local users get zero-latency LSP, cloud users still get completions.
- Graceful degradation: if neither is available, editor works without LSP (already implemented).

**Cons:**
- Mixed security model: some users' code goes to a server, some doesn't.
- Two code paths to maintain.
- Remote fallback still has the server scaling problem.

**Implementation sketch:**
```js
// In LspContext.jsx:
const BRIDGE_URL = navigator.webdriver
  ? 'wss://dsx.yourdomain.com/lsp'
  : 'ws://localhost:3001';
```
Or: try localhost with a 2-second timeout, then retry with remote URL.

**Best for:** Products in transition — shipping locally today but planning SaaS tomorrow.

---

## 4. SaaS Isolated Environment Model

If DSX becomes a hosted product, here is the recommended architecture for safe, isolated user workspaces.

### Per-User Workspace Lifecycle

```
1. User logs in to DSX
2. User selects a strategy from the catalogue
3. Server: git clone {central_repo} /workspaces/{userId}/{strategyId}
4. Server: assign a Pyright process to this workspace
5. Server: assign a WebSocket endpoint for this user
6. Browser connects to: wss://dsx.yourdomain.com/lsp/{userId}/{sessionId}
7. User edits files
8. Changes are synced to /workspaces/{userId}/{strategyId}/ on server
9. User clicks "Commit" → server: git commit + push to central repo
10. On disconnect: server: cleanup workspace (delete or archive)
```

### Isolation Requirements

Each user's workspace must be isolated so:
- One user's code cannot read another user's files.
- A crashed Pyright process does not affect other users.
- A malicious file cannot execute on the server.

**Options for isolation:**

| Method | Description | Cost | Complexity |
|---|---|---|---|
| Process isolation | Each user gets their own OS process (simple, current approach extended) | Low | Low |
| Container (Docker) | Each workspace in a Docker container | Medium | Medium |
| VM | Each user gets a lightweight VM (Firecracker/gVisor) | High | High |
| Wasm sandbox | Run Pyright in a WebAssembly sandbox | Low/Medium | Very High |

**Recommendation for Phase 2:** Process isolation with a container per user is the best balance of safety and cost. Use Docker with CPU/memory limits per container.

---

## 5. Strategy Cloning Model

### The Pattern

```
Central Strategy Repository (Git)
├── strategy-A/
│   ├── rules/
│   ├── flows/
│   └── config/
├── strategy-B/
└── strategy-C/
```

When a user opens `strategy-A`:
```
Server: git clone central_repo /workspaces/{userId}/strategy-A/
         git checkout {branch}
User edits
Server: git commit -m "Changes by {userId}" && git push
```

### Key Design Questions

**Q: One repo or many repos?**
- One monorepo: easier admin, harder to give users partial access.
- One repo per strategy: cleaner isolation, more repos to manage.
- Recommendation: one repo per strategy, with a central catalogue (a database that maps `strategyId → repoUrl`).

**Q: Branch per user or fork per user?**
- Branch per user: `user/alice/feature-x` on the shared repo. Easier merging but pollutes the repo.
- Fork per user: Alice gets her own fork. Cleaner but more infrastructure.
- Recommendation: for a small team, branches. For a multi-tenant SaaS, forks.

**Q: When to push?**
- On explicit user action ("Commit & Push" button): safer, more intentional.
- On autosave: risky (may push broken code), but better for non-developers.
- Recommendation: explicit commit with a message, like GitHub's web editor.

---

## 6. Performance Tradeoffs

### Autocomplete Latency

| Architecture | Typical latency | Why |
|---|---|---|
| Frontend LSP (localhost) | 20–80ms | WebSocket round-trip is loopback (no network) |
| Backend LSP (same region) | 60–150ms | Network + server processing |
| Backend LSP (cross-region) | 100–400ms | Geographic distance |
| No LSP | 0ms | Local Monaco keyword matching only |

For a good UX, completion should feel instant (< 100ms). Frontend LSP delivers this. Backend LSP in the same datacenter region is acceptable. Cross-region is noticeable.

### File Sync Cost

Currently, all Python files are synced to the bridge at workspace open time. For a project with 60 files × average 5KB = 300KB of data transferred at startup. This is negligible locally but worth noting for a SaaS model.

**Future optimisation:** Lazy-load files — only sync a file to the LSP when it is opened. Pyright will have less context initially but avoids the startup burst.

### Memory Per User (Backend LSP)

Pyright language server typically uses 100–350MB of RAM per process. For a SaaS product with 100 concurrent users, this is 10–35GB of RAM dedicated to LSP alone. This is the main cost driver for backend LSP.

**Mitigation strategies:**
- Use a single shared Pyright instance with multiple workspaces (Pyright supports this but isolation is weaker).
- Implement an idle timeout: kill Pyright after 10 minutes of inactivity, restart on next request.
- Use a smaller/faster language server for basic completions (e.g., Jedi via Python subprocess) as a low-cost fallback.

---

## 7. Recommended Migration Path

### Phase 1 (Current) — Local Developer Tool
- LSP bridge runs on localhost.
- Users install Node.js and run two commands.
- Works today. Good for internal developers.

### Phase 2 — Packaged Tool (Electron or VS Code Extension)
- Bundle the lsp-bridge inside an Electron app or a VS Code extension.
- User runs one app, both the React frontend and the bridge start automatically.
- No need for users to know about Node.js or `npm start`.
- LSP remains local (best latency, best privacy).

### Phase 3 — Hosted Web App (SaaS)
- Deploy React app as a static site (CDN).
- Deploy lsp-bridge as a containerised service (Kubernetes).
- Each user session gets a container with Pyright.
- Integrate Git: clone on open, commit/push on save.
- Add authentication (OAuth with GitHub).
- Central strategy catalogue (database).

### Phase 4 — Full SADID Replacement (FastAPI Backend)
- Add FastAPI backend per the target architecture in the project brief.
- Flow Designer, Table Editor, Test Console, Compare Console.
- Job queue for running Python scripts (Celery/RQ).
- Object storage for generated artifacts (xlsx/csv/logs).
- WebSocket/SSE for long-running job progress.

---

## 8. Decision Matrix — When to Choose What

| Scenario | LSP Placement | Rationale |
|---|---|---|
| Internal dev tool, local machine | Frontend (localhost bridge) | Zero cost, zero latency, private |
| Open-source tool, self-hosted | Frontend (localhost bridge) | Users control their own machine |
| Hosted demo / prototype | Remote bridge on a shared server | Simple to demo, doesn't scale |
| SaaS product (< 50 concurrent users) | Backend LSP (shared server) | Low enough volume for a single VM |
| SaaS product (50–500 concurrent users) | Backend LSP (container per user, idle timeout) | Need isolation + cost control |
| SaaS product (500+ concurrent users) | Backend LSP (auto-scaled containers) + CDN | Need horizontal scaling |
| Offline-first or air-gapped environment | Frontend (bundled Electron) | Cannot rely on remote servers |

---

## 9. Summary of Key Decisions

| Decision | Current Choice | Future Recommendation |
|---|---|---|
| LSP location | Localhost bridge | Backend container per user (Phase 3+) |
| File storage | Browser memory / GitHub API | Server-side Git clones per user |
| Authentication | GitHub token in React state | OAuth 2.0 with session tokens |
| Git push | Stub (not implemented) | GitHub Contents API or server-side git CLI |
| Multi-user isolation | N/A (single user) | Docker container per workspace |
| Workspace lifecycle | Manual (user runs commands) | Automatic (server provisions on login) |
| Language support | Python only (Pyright) | Extensible per-language bridge routing |
