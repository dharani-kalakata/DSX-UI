/**
 * FileTreeItem — a single node (file or directory) in the file tree.
 *
 * Directories show ▸/▾ arrow indicators and are expandable/collapsible.
 * Files show a small colored type badge (e.g. PY, JS, JSON).
 * Clicking a file reads its content and opens it in the Monaco editor.
 */

import { useState } from 'react';
import { useFileContext } from '../../contexts/FileContext';
import { readFileContent } from '../../services/fileSystemService';
import { fetchFileContent } from '../../services/githubService';
import { getLanguageFromPath } from '../Editor/MonacoEditor';
import { getFileIconInfo } from '../../utils/fileIcons';

export default function FileTreeItem({ node, depth }) {
  const [expanded, setExpanded] = useState(false);
  const { openFile, source, githubInfo } = useFileContext();

  const isDir = node.type === 'directory';

  /**
   * Toggle directory expansion, or read + open a file in the editor.
   */
  async function handleClick() {
    if (isDir) {
      setExpanded((prev) => !prev);
      return;
    }

    try {
      let content = '';
      if (source === 'local' && node.handle) {
        content = await readFileContent(node.handle);
      } else if (source === 'github' && githubInfo) {
        content = await fetchFileContent(
          githubInfo.owner,
          githubInfo.repo,
          node.path,
          githubInfo.branch,
          githubInfo.token
        );
      }

      openFile({
        path: node.path,
        name: node.name,
        content,
        language: getLanguageFromPath(node.path),
        handle: node.handle || null,
      });
    } catch (err) {
      console.error('Failed to open file:', err);
    }
  }

  return (
    <li className="file-tree-item">
      <div
        className={`file-tree-label ${isDir ? 'dir-node' : 'file-node'}`}
        style={{ paddingLeft: `${depth * 14 + 4}px` }}
        onClick={handleClick}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && handleClick()}
      >
        {/* Expand/collapse arrow — visible only for directories */}
        <span className="tree-arrow" aria-hidden="true">
          {isDir ? (expanded ? '▾' : '▸') : ''}
        </span>

        {/* Directory or file icon */}
        {isDir ? (
          <span className="icon-folder">{expanded ? '📂' : '📁'}</span>
        ) : (
          <FileBadge filename={node.name} />
        )}

        <span className="file-name">{node.name}</span>
      </div>

      {/* Recursively render children when expanded */}
      {isDir && expanded && node.children && (
        <ul className="file-tree-list">
          {node.children.map((child) => (
            <FileTreeItem key={child.path} node={child} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * FileBadge — renders a small colored label for a file's type.
 * @param {{ filename: string }} props
 */
function FileBadge({ filename }) {
  const { label, color } = getFileIconInfo(filename);
  return (
    <span
      className="file-badge"
      style={{
        color,
        backgroundColor: color + '22',
        borderColor: color + '55',
      }}
    >
      {label}
    </span>
  );
}

