/**
 * FileTree — renders the workspace file/folder tree in the left panel.
 *
 * Receives the tree from FileContext and renders FileTreeItem for each node.
 */

import { useFileContext } from '../../contexts/FileContext';
import FileTreeItem from './FileTreeItem';
import './FileTree.css';

export default function FileTree() {
  const { fileTree } = useFileContext();

  if (!fileTree || fileTree.length === 0) {
    return <div className="file-tree-empty">No files loaded.</div>;
  }

  return (
    <div className="file-tree">
      <div className="file-tree-header">EXPLORER</div>
      <ul className="file-tree-list">
        {fileTree.map((node) => (
          <FileTreeItem key={node.path} node={node} depth={0} />
        ))}
      </ul>
    </div>
  );
}
