/**
 * GitContext — lightweight state for GitHub interaction status.
 *
 * Tracks repo URL, connection status, and loading/error states
 * for push and pull operations.
 */

import { createContext, useContext, useState, useCallback } from 'react';
import { pushToRepo, pullFromRepo } from '../services/githubService';

const GitContext = createContext(null);

export function GitProvider({ children }) {
  const [repoUrl, setRepoUrl] = useState('');
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  /**
   * Parse "owner/repo" from a GitHub URL or shorthand.
   * @param {string} url - e.g. "https://github.com/owner/repo" or "owner/repo"
   * @returns {{ owner: string, repo: string } | null}
   */
  const parseRepo = useCallback((url) => {
    const match = url.match(/(?:github\.com\/)?([^/]+)\/([^/\s]+)/);
    if (!match) return null;
    return { owner: match[1], repo: match[2].replace(/\.git$/, '') };
  }, []);

  const push = useCallback(
    async (files, commitMessage) => {
      const parsed = parseRepo(repoUrl);
      if (!parsed) {
        setMessage('Invalid repository URL.');
        return;
      }
      setLoading(true);
      setMessage('');
      try {
        const result = await pushToRepo(parsed.owner, parsed.repo, files, commitMessage, token);
        setMessage(result.message);
      } catch (err) {
        setMessage(`Push failed: ${err.message}`);
      } finally {
        setLoading(false);
      }
    },
    [repoUrl, token, parseRepo]
  );

  const pull = useCallback(async () => {
    const parsed = parseRepo(repoUrl);
    if (!parsed) {
      setMessage('Invalid repository URL.');
      return;
    }
    setLoading(true);
    setMessage('');
    try {
      const result = await pullFromRepo(parsed.owner, parsed.repo, 'main', token);
      setMessage(result.message);
    } catch (err) {
      setMessage(`Pull failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [repoUrl, token, parseRepo]);

  const value = {
    repoUrl,
    setRepoUrl,
    token,
    setToken,
    loading,
    message,
    setMessage,
    parseRepo,
    push,
    pull,
  };

  return <GitContext.Provider value={value}>{children}</GitContext.Provider>;
}

/**
 * Hook to access git context. Must be used within a GitProvider.
 */
export function useGitContext() {
  const ctx = useContext(GitContext);
  if (!ctx) throw new Error('useGitContext must be used within a GitProvider');
  return ctx;
}
