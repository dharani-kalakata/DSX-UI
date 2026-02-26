/**
 * FileContext — global state for the workspace file tree and open editors.
 *
 * Tracks:
 *  - fileTree: the nested array of FileNode objects
 *  - openTabs: list of currently open editor tabs
 *  - activeFile: the file currently displayed in Monaco
 *  - source: whether files came from 'local' or 'github'
 *  - dirHandle: the FileSystemDirectoryHandle when using local files
 *  - githubInfo: { owner, repo, branch, token } when using GitHub
 */

import { createContext, useContext, useReducer, useCallback } from 'react';

const FileContext = createContext(null);

const initialState = {
  fileTree: [],
  openTabs: [],       // [{ path, name, content, language, handle?, dirty }]
  activeFile: null,    // path string of the active tab
  source: null,        // 'local' | 'github'
  dirHandle: null,
  githubInfo: null,    // { owner, repo, branch, token }
};

function fileReducer(state, action) {
  switch (action.type) {
    case 'SET_FILE_TREE':
      return { ...state, fileTree: action.payload.tree, source: action.payload.source };

    case 'SET_DIR_HANDLE':
      return { ...state, dirHandle: action.payload };

    case 'SET_GITHUB_INFO':
      return { ...state, githubInfo: action.payload };

    case 'OPEN_FILE': {
      const { path, name, content, language, handle } = action.payload;
      const exists = state.openTabs.find((t) => t.path === path);
      if (exists) {
        return { ...state, activeFile: path };
      }
      return {
        ...state,
        openTabs: [...state.openTabs, { path, name, content, language, handle, dirty: false }],
        activeFile: path,
      };
    }

    case 'CLOSE_TAB': {
      const filtered = state.openTabs.filter((t) => t.path !== action.payload);
      const newActive =
        state.activeFile === action.payload
          ? filtered.length > 0
            ? filtered[filtered.length - 1].path
            : null
          : state.activeFile;
      return { ...state, openTabs: filtered, activeFile: newActive };
    }

    case 'SET_ACTIVE_FILE':
      return { ...state, activeFile: action.payload };

    case 'UPDATE_FILE_CONTENT':
      return {
        ...state,
        openTabs: state.openTabs.map((t) =>
          t.path === action.payload.path
            ? { ...t, content: action.payload.content, dirty: true }
            : t
        ),
      };

    case 'MARK_SAVED':
      return {
        ...state,
        openTabs: state.openTabs.map((t) =>
          t.path === action.payload ? { ...t, dirty: false } : t
        ),
      };

    case 'RESET':
      return { ...initialState };

    default:
      return state;
  }
}

export function FileProvider({ children }) {
  const [state, dispatch] = useReducer(fileReducer, initialState);

  const setFileTree = useCallback((tree, source) => {
    dispatch({ type: 'SET_FILE_TREE', payload: { tree, source } });
  }, []);

  const setDirHandle = useCallback((handle) => {
    dispatch({ type: 'SET_DIR_HANDLE', payload: handle });
  }, []);

  const setGithubInfo = useCallback((info) => {
    dispatch({ type: 'SET_GITHUB_INFO', payload: info });
  }, []);

  const openFile = useCallback((file) => {
    dispatch({ type: 'OPEN_FILE', payload: file });
  }, []);

  const closeTab = useCallback((path) => {
    dispatch({ type: 'CLOSE_TAB', payload: path });
  }, []);

  const setActiveFile = useCallback((path) => {
    dispatch({ type: 'SET_ACTIVE_FILE', payload: path });
  }, []);

  const updateFileContent = useCallback((path, content) => {
    dispatch({ type: 'UPDATE_FILE_CONTENT', payload: { path, content } });
  }, []);

  const markSaved = useCallback((path) => {
    dispatch({ type: 'MARK_SAVED', payload: path });
  }, []);

  const reset = useCallback(() => {
    dispatch({ type: 'RESET' });
  }, []);

  const value = {
    ...state,
    setFileTree,
    setDirHandle,
    setGithubInfo,
    openFile,
    closeTab,
    setActiveFile,
    updateFileContent,
    markSaved,
    reset,
  };

  return <FileContext.Provider value={value}>{children}</FileContext.Provider>;
}

/**
 * Hook to access file context. Must be used within a FileProvider.
 */
export function useFileContext() {
  const ctx = useContext(FileContext);
  if (!ctx) throw new Error('useFileContext must be used within a FileProvider');
  return ctx;
}
