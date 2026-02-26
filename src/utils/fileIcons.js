/**
 * fileIcons.js — maps file names / extensions to a colored label badge.
 *
 * Returns { label, color } used to render a small colored badge next to
 * each file in the file tree, similar to VS Code file icon themes.
 */

/** @type {Record<string, { label: string, color: string }>} */
const EXT_MAP = {
  py:   { label: 'PY',   color: '#3572A5' },
  js:   { label: 'JS',   color: '#d4bb31' },
  jsx:  { label: 'JSX',  color: '#61DAFB' },
  ts:   { label: 'TS',   color: '#3178C6' },
  tsx:  { label: 'TSX',  color: '#61DAFB' },
  json: { label: 'JSON', color: '#cbcb41' },
  css:  { label: 'CSS',  color: '#9B59B6' },
  html: { label: 'HTML', color: '#E44D26' },
  md:   { label: 'MD',   color: '#519aba' },
  xml:  { label: 'XML',  color: '#e37933' },
  yaml: { label: 'YAML', color: '#cb171e' },
  yml:  { label: 'YAML', color: '#cb171e' },
  sql:  { label: 'SQL',  color: '#e38c00' },
  sh:   { label: 'SH',   color: '#4EAA25' },
  csv:  { label: 'CSV',  color: '#237346' },
  txt:  { label: 'TXT',  color: '#888888' },
  env:  { label: 'ENV',  color: '#6e9a72' },
  toml: { label: 'TOML', color: '#9c4221' },
  ini:  { label: 'INI',  color: '#6e9a72' },
  cfg:  { label: 'CFG',  color: '#6e9a72' },
};

/** Special full-filename overrides. */
const NAME_MAP = {
  'package.json':       { label: 'NPM',  color: '#cc3534' },
  'tsconfig.json':      { label: 'TS',   color: '#3178C6' },
  'pyrightconfig.json': { label: 'PYR',  color: '#3572A5' },
  '.gitignore':         { label: 'GIT',  color: '#F05032' },
  '.env':               { label: 'ENV',  color: '#6e9a72' },
  'dockerfile':         { label: 'DOCK', color: '#2496ED' },
  'makefile':           { label: 'MAKE', color: '#427819' },
  'readme.md':          { label: 'MD',   color: '#519aba' },
};

/**
 * Get the display badge info for a file name.
 *
 * @param {string} filename - e.g. "my_module.py"
 * @returns {{ label: string, color: string }}
 */
export function getFileIconInfo(filename) {
  const lower = filename.toLowerCase();

  if (NAME_MAP[lower]) return NAME_MAP[lower];

  const ext = lower.split('.').pop() || '';
  return EXT_MAP[ext] || { label: ext.toUpperCase().slice(0, 4) || 'FILE', color: '#888888' };
}
