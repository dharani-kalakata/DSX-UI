/**
 * EditorTabs — horizontal tab bar for open files in the editor.
 *
 * Shows file name, a dirty indicator, and a close button per tab.
 */

import { useFileContext } from '../../contexts/FileContext';

export default function EditorTabs() {
  const { openTabs, activeFile, setActiveFile, closeTab } = useFileContext();

  if (openTabs.length === 0) return null;

  return (
    <div className="editor-tabs">
      {openTabs.map((tab) => (
        <div
          key={tab.path}
          className={`editor-tab ${tab.path === activeFile ? 'active' : ''}`}
          onClick={() => setActiveFile(tab.path)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && setActiveFile(tab.path)}
        >
          <span className="tab-name">
            {tab.dirty && <span className="tab-dirty">●</span>}
            {tab.name}
          </span>
          <button
            className="tab-close"
            onClick={(e) => {
              e.stopPropagation();
              closeTab(tab.path);
            }}
            aria-label={`Close ${tab.name}`}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
