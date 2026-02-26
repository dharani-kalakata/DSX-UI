/**
 * App — root component for DSX.
 *
 * Manages the top-level view state: landing page ↔ editor.
 * Wraps the tree with FileProvider, GitProvider, and LspProvider.
 */

import { useState } from 'react';
import { FileProvider } from './contexts/FileContext';
import { GitProvider } from './contexts/GitContext';
import { LspProvider } from './contexts/LspContext';
import LandingPage from './components/LandingPage/LandingPage';
import EditorLayout from './components/Editor/EditorLayout';
import './App.css';

function App() {
  const [view, setView] = useState('landing'); // 'landing' | 'editor'

  return (
    <FileProvider>
      <GitProvider>
        <LspProvider>
          {view === 'landing' ? (
            <LandingPage onOpenEditor={() => setView('editor')} />
          ) : (
            <EditorLayout onBack={() => setView('landing')} />
          )}
        </LspProvider>
      </GitProvider>
    </FileProvider>
  );
}

export default App;
