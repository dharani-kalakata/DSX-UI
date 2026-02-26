/**
 * GitPanel — footer toolbar for GitHub interactions.
 *
 * Provides repo URL input, token field, and Push / Pull buttons.
 * Displays status messages from git operations.
 */

import { useGitContext } from '../../contexts/GitContext';
import { useFileContext } from '../../contexts/FileContext';
import './GitPanel.css';

export default function GitPanel() {
  const { repoUrl, setRepoUrl, token, setToken, loading, message, push, pull } = useGitContext();
  const { openTabs, source } = useFileContext();

  /**
   * Gather dirty files and push them.
   */
  function handlePush() {
    const dirtyFiles = openTabs
      .filter((t) => t.dirty)
      .map((t) => ({ path: t.path, content: t.content }));
    push(dirtyFiles, 'Update from DSX');
  }

  return (
    <div className="git-panel">
      <div className="git-panel-row">
        <span className="git-label">Git:</span>
        <input
          className="git-input"
          type="text"
          placeholder="owner/repo or GitHub URL"
          value={repoUrl}
          onChange={(e) => setRepoUrl(e.target.value)}
        />
        <input
          className="git-input git-token"
          type="password"
          placeholder="Token"
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
        <button className="btn btn-secondary" onClick={pull} disabled={loading}>
          ⬇ Pull
        </button>
        <button className="btn btn-secondary" onClick={handlePush} disabled={loading}>
          ⬆ Push
        </button>
        {source && <span className="git-source">Source: {source}</span>}
      </div>
      {message && <div className="git-message">{message}</div>}
    </div>
  );
}
