/**
 * EditorLayout — the main workspace view.
 *
 * Layout:
 *  ┌──────────┬────────────────────────────────────┐
 *  │ FileTree │  EditorTabs                        │
 *  │  (25%)   │  MonacoEditor (+ LSP)              │
 *  │          │                                    │
 *  │          ├────────────────────────────────────│
 *  │          │  GitPanel (bottom toolbar)          │
 *  └──────────┴────────────────────────────────────┘
 *
 * On mount: reads all Python files from the project and initialises the
 * LSP session so Pyright has full cross-file context from the start.
 * On unmount: disconnects the LSP session and cleans up.
 */

import { useEffect } from 'react';
import FileTree from '../FileTree/FileTree';
import MonacoEditor from './MonacoEditor';
import EditorTabs from './EditorTabs';
import GitPanel from '../GitPanel/GitPanel';
import { useFileContext } from '../../contexts/FileContext';
import { useLspContext } from '../../contexts/LspContext';
import { writeFileContent, readFileContent } from '../../services/fileSystemService';
import { fetchFileContent } from '../../services/githubService';
import './EditorLayout.css';

/** Maximum Python files to sync to Pyright (prevents overwhelming large repos). */
const MAX_LSP_FILES = 60;

export default function EditorLayout({ onBack }) {
  const { openTabs, activeFile, markSaved, source, fileTree, dirHandle, githubInfo } =
    useFileContext();
  const { initLsp, disconnect, ready, error } = useLspContext();

  // ── LSP initialisation ────────────────────────────────────────────────────
  useEffect(() => {
    if (!fileTree.length) return;

    async function startLsp() {
      const pyNodes = collectPythonFiles(fileTree).slice(0, MAX_LSP_FILES);
      if (pyNodes.length === 0) return; // no Python → skip LSP

      let files = [];
      if (source === 'local') {
        files = await Promise.all(
          pyNodes.map(async (node) => ({
            path: node.path,
            content: await readFileContent(node.handle).catch(() => ''),
          }))
        );
      } else if (source === 'github' && githubInfo) {
        files = await Promise.all(
          pyNodes.map(async (node) => ({
            path: node.path,
            content: await fetchFileContent(
              githubInfo.owner,
              githubInfo.repo,
              node.path,
              githubInfo.branch,
              githubInfo.token
            ).catch(() => ''),
          }))
        );
      }

      if (files.length > 0) initLsp(files);
    }

    startLsp();
  }, [fileTree]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Cleanup on unmount ────────────────────────────────────────────────────
  useEffect(() => () => disconnect(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Save active file ──────────────────────────────────────────────────────
  async function handleSave() {
    const tab = openTabs.find((t) => t.path === activeFile);
    if (!tab || !tab.dirty) return;

    if (source === 'local' && tab.handle) {
      try {
        await writeFileContent(tab.handle, tab.content);
        markSaved(tab.path);
      } catch (err) {
        console.error('Save failed:', err);
      }
    } else {
      markSaved(tab.path);
    }
  }

  return (
    <div className="editor-layout">
      {/* Toolbar */}
      <div className="editor-toolbar">
        <button className="btn btn-secondary" onClick={onBack}>
          ← Back
        </button>
        <span className="toolbar-title">DSX Editor</span>
        <span className="lsp-status" title={error || 'Language server status'}>
          {ready ? '⬤ Pyright' : error ? '⬤ LSP off' : '◌ LSP…'}
        </span>
        <button className="btn btn-primary" onClick={handleSave}>
          💾 Save
        </button>
      </div>

      {/* Main split: sidebar + editor */}
      <div className="editor-main">
        <aside className="editor-sidebar">
          <FileTree />
        </aside>
        <div className="editor-center">
          <EditorTabs />
          <div className="editor-monaco">
            <MonacoEditor />
          </div>
        </div>
      </div>

      {/* Git panel footer */}
      <GitPanel />
    </div>
  );
}

/**
 * Recursively collect all .py file nodes from a file tree.
 * @param {Array} nodes
 * @returns {Array}
 */
function collectPythonFiles(nodes) {
  const result = [];
  for (const node of nodes) {
    if (node.type === 'file' && node.name.endsWith('.py')) result.push(node);
    if (node.type === 'directory' && node.children) {
      result.push(...collectPythonFiles(node.children));
    }
  }
  return result;
}

