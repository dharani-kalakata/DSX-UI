/**
 * File System Access API service.
 *
 * Wraps the browser File System Access API to open a local directory,
 * read its tree structure, read file contents, and write back changes.
 * Falls back gracefully when the API is not supported (non-Chromium browsers).
 */

/**
 * Check whether the File System Access API is available in this browser.
 * @returns {boolean}
 */
export function isFileSystemAccessSupported() {
  return 'showDirectoryPicker' in window;
}

/**
 * Prompt the user to pick a local directory and return its handle.
 * @returns {Promise<FileSystemDirectoryHandle>}
 */
export async function openLocalDirectory() {
  if (!isFileSystemAccessSupported()) {
    throw new Error(
      'File System Access API is not supported in this browser. Please use a Chromium-based browser.'
    );
  }
  return window.showDirectoryPicker({ mode: 'readwrite' });
}

/**
 * Recursively read a directory handle into a tree of FileNode objects.
 *
 * @param {FileSystemDirectoryHandle} dirHandle - The directory to read.
 * @param {string} [path=''] - Accumulated path prefix.
 * @returns {Promise<Array<{name: string, path: string, type: 'file'|'directory', children?: Array}>>}
 */
export async function buildFileTree(dirHandle, path = '') {
  const entries = [];

  for await (const [name, handle] of dirHandle.entries()) {
    const entryPath = path ? `${path}/${name}` : name;

    if (handle.kind === 'directory') {
      const children = await buildFileTree(handle, entryPath);
      entries.push({ name, path: entryPath, type: 'directory', children, handle });
    } else {
      entries.push({ name, path: entryPath, type: 'file', handle });
    }
  }

  // Sort: directories first, then alphabetical
  entries.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return entries;
}

/**
 * Read the text content of a file handle.
 * @param {FileSystemFileHandle} fileHandle
 * @returns {Promise<string>}
 */
export async function readFileContent(fileHandle) {
  const file = await fileHandle.getFile();
  return file.text();
}

/**
 * Write text content to a file handle.
 * @param {FileSystemFileHandle} fileHandle
 * @param {string} content
 * @returns {Promise<void>}
 */
export async function writeFileContent(fileHandle, content) {
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}
