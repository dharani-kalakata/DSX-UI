/**
 * OverviewTab — a welcome / overview panel on the landing page.
 */

export default function OverviewTab() {
  return (
    <div className="overview-tab">
      <h2>Welcome to DSX</h2>
      <p>
        DSX (Decision Strategy Experience) is your workspace for building,
        editing, and testing decision strategies. Open a project from your
        local file system or clone a repository from GitHub to get started.
      </p>
      <ul>
        <li>📂 Open local projects using the File System Access API</li>
        <li>🐙 Clone and edit GitHub repositories</li>
        <li>✏️ Full-featured code editing with Monaco Editor</li>
        <li>🔀 Push and pull changes to GitHub</li>
      </ul>
    </div>
  );
}
