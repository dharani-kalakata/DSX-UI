/**
 * GitHub API service.
 *
 * Provides functions to interact with the GitHub REST API:
 * fetching repository file trees, reading file contents, and
 * placeholder operations for push/pull workflows.
 *
 * Note: In production these would go through a backend proxy that holds
 * the OAuth token. For now we accept a personal access token directly.
 */

const GITHUB_API = 'https://api.github.com';

/**
 * Fetch the recursive file tree of a GitHub repository.
 *
 * @param {string} owner  - Repository owner (user or org).
 * @param {string} repo   - Repository name.
 * @param {string} [branch='main'] - Branch to fetch.
 * @param {string} [token=''] - Optional GitHub personal access token.
 * @returns {Promise<Array<{name: string, path: string, type: 'file'|'directory', children?: Array}>>}
 */
export async function fetchRepoTree(owner, repo, branch = 'main', token = '') {
  const headers = { Accept: 'application/vnd.github.v3+json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(
    `${GITHUB_API}/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`,
    { headers }
  );

  if (!res.ok) {
    throw new Error(`GitHub API error: ${res.status} ${res.statusText}`);
  }

  const data = await res.json();
  return buildTreeFromFlat(data.tree);
}

/**
 * Convert GitHub's flat tree array into a nested tree structure.
 *
 * @param {Array<{path: string, type: string}>} flatTree - Array from GitHub Trees API.
 * @returns {Array<{name: string, path: string, type: 'file'|'directory', children?: Array}>}
 */
function buildTreeFromFlat(flatTree) {
  const root = [];
  const map = {};

  for (const item of flatTree) {
    const parts = item.path.split('/');
    const name = parts[parts.length - 1];
    const type = item.type === 'tree' ? 'directory' : 'file';
    const node = { name, path: item.path, type, sha: item.sha };

    if (type === 'directory') {
      node.children = [];
      map[item.path] = node;
    }

    if (parts.length === 1) {
      root.push(node);
    } else {
      const parentPath = parts.slice(0, -1).join('/');
      if (map[parentPath]) {
        map[parentPath].children.push(node);
      }
    }
  }

  return sortTree(root);
}

/**
 * Recursively sort a tree: directories first, then alphabetical.
 * @param {Array} nodes
 * @returns {Array}
 */
function sortTree(nodes) {
  nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  for (const node of nodes) {
    if (node.children) sortTree(node.children);
  }
  return nodes;
}

/**
 * Fetch the raw content of a single file from a GitHub repo.
 *
 * @param {string} owner
 * @param {string} repo
 * @param {string} path  - File path within the repo.
 * @param {string} [branch='main']
 * @param {string} [token='']
 * @returns {Promise<string>}
 */
export async function fetchFileContent(owner, repo, path, branch = 'main', token = '') {
  const headers = { Accept: 'application/vnd.github.v3.raw' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(
    `${GITHUB_API}/repos/${owner}/${repo}/contents/${path}?ref=${branch}`,
    { headers }
  );

  if (!res.ok) {
    throw new Error(`GitHub API error: ${res.status} ${res.statusText}`);
  }

  return res.text();
}

/**
 * Placeholder: push local changes to a GitHub repo.
 * In production this would commit via the Git Data API or go through a backend.
 *
 * @param {string} owner
 * @param {string} repo
 * @param {Array<{path: string, content: string}>} files
 * @param {string} message - Commit message.
 * @param {string} [token='']
 * @returns {Promise<{success: boolean, message: string}>}
 */
export async function pushToRepo(owner, repo, files, message, token = '') {
  // TODO: Implement via GitHub Git Data API (create blobs, tree, commit)
  console.warn('pushToRepo is a placeholder — not yet implemented.');
  return { success: false, message: 'Push not yet implemented. Will be available with backend integration.' };
}

/**
 * Placeholder: pull latest changes from a GitHub repo.
 *
 * @param {string} owner
 * @param {string} repo
 * @param {string} [branch='main']
 * @param {string} [token='']
 * @returns {Promise<{success: boolean, message: string}>}
 */
export async function pullFromRepo(owner, repo, branch = 'main', token = '') {
  // TODO: Implement via backend git pull
  console.warn('pullFromRepo is a placeholder — not yet implemented.');
  return { success: false, message: 'Pull not yet implemented. Will be available with backend integration.' };
}
