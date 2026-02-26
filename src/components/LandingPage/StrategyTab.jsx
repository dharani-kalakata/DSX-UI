/**
 * StrategyTab — lets the user choose a project source and open the editor.
 *
 * Provides two paths:
 *  1. Open a local folder via the File System Access API.
 *  2. Enter a GitHub repo URL to fetch remotely.
 */

import { useState } from 'react';
import { useFileContext } from '../../contexts/FileContext';
import { useGitContext } from '../../contexts/GitContext';
import { openLocalDirectory, buildFileTree } from '../../services/fileSystemService';
import { fetchRepoTree } from '../../services/githubService';
import { isFileSystemAccessSupported } from '../../services/fileSystemService';

export default function StrategyTab({ onOpenEditor }) {
  const { setFileTree, setDirHandle, setGithubInfo } = useFileContext();
  const { repoUrl, setRepoUrl, token, setToken, parseRepo } = useGitContext();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  /**
   * Open a local directory, build the file tree, and navigate to the editor.
   */
  async function handleOpenLocal() {
    setError('');
    try {
      const handle = await openLocalDirectory();
      const tree = await buildFileTree(handle);
      setDirHandle(handle);
      setFileTree(tree, 'local');
      onOpenEditor();
    } catch (err) {
      setError(err.message);
    }
  }

  /**
   * Fetch a GitHub repo tree and navigate to the editor.
   */
  async function handleOpenGithub() {
    setError('');
    const parsed = parseRepo(repoUrl);
    if (!parsed) {
      setError('Enter a valid GitHub URL or owner/repo.');
      return;
    }
    setLoading(true);
    try {
      const tree = await fetchRepoTree(parsed.owner, parsed.repo, 'main', token);
      setGithubInfo({ ...parsed, branch: 'main', token });
      setFileTree(tree, 'github');
      onOpenEditor();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="strategy-tab">
      <h2>Open a Strategy Project</h2>

      {/* Local folder */}
      <section className="strategy-section">
        <h3>📂 Local Folder</h3>
        <p>Open a folder from your machine to edit files directly.</p>
        <button
          className="btn btn-primary"
          onClick={handleOpenLocal}
          disabled={!isFileSystemAccessSupported()}
        >
          Open Local Folder
        </button>
        {!isFileSystemAccessSupported() && (
          <p className="hint">
            File System Access API is not supported in this browser.
            Use Chrome or Edge.
          </p>
        )}
      </section>

      {/* GitHub repo */}
      <section className="strategy-section">
        <h3>🐙 GitHub Repository</h3>
        <div className="input-group">
          <input
            type="text"
            placeholder="owner/repo or GitHub URL"
            value={repoUrl}
            onChange={(e) => setRepoUrl(e.target.value)}
          />
          <input
            type="password"
            placeholder="Token (optional, for private repos)"
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
          <button className="btn btn-primary" onClick={handleOpenGithub} disabled={loading}>
            {loading ? 'Loading…' : 'Fetch Repository'}
          </button>
        </div>
      </section>

      {error && <p className="error-msg">{error}</p>}
    </div>
  );
}
