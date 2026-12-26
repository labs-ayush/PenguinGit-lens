# 🐧 PenguinGit Lens

**PenguinGit Lens** is a lightweight, high-performance VS Code extension — an open-source, 100% free answer to GitLens. It brings inline blame, rich commit hover cards, a visual commit graph panel, and file revision history directly into VS Code, powered by the local **PenguinGit Engine** background daemon.

---

## ✨ Features

- 👁️ **Inline Current-Line Blame**: Subtle ghost-text annotation displaying author, relative age, and commit summary for the line under your cursor (`Alt+B`).
- 🔎 **Git CodeLens**: File-level authorship lens showing the most recent commit and unique contributor count at the top of each editor (`Shift+Alt+B`).
- 💬 **Commit Hover Cards**: Rich Markdown popups showing full commit hash, author details, relative time, summary, and quick action links (`git:` diff, File History, Desktop App).
- 📊 **Visual Commit Graph Panel**: Responsive DAG visual commit graph in the sidebar with live search/filter (`/` or `Ctrl/Cmd+F`), click-to-filter branch badges & authors, pagination (`Load More`), and refs.
- 📜 **File Revision History**: Right-click any file in Explorer to view its full commit history timeline following renames.
- 🛟 **Local Git Fallback**: Automatically falls back to safe, read-only local `git` CLI commands when the PenguinGit Engine daemon is offline.
- 🔗 **Desktop App Handoff**: Deep-link integration (`penguingit://`) launching the PenguinGit Desktop App for complex workflows (Interactive Rebase, 3-Way Merge Conflict Resolution).

---

## 🏗️ Architecture: The Shared Engine Model

PenguinGit Lens is a thin client that talks to the local **PenguinGit Engine** daemon via JSON-RPC 2.0 / MCP over Unix domain sockets (`$XDG_RUNTIME_DIR/penguingit/penguingit-mcp.sock`) or TCP (`127.0.0.1:34284`), with an optional read-only local `git` CLI fallback when the daemon is offline.

```mermaid
graph TD
    classDef client fill:#1e293b,stroke:#38bdf8,stroke-width:2px,color:#f8fafc;
    classDef transport fill:#1e293b,stroke:#fbbf24,stroke-width:2px,color:#f8fafc;
    classDef engine fill:#1e293b,stroke:#34d399,stroke-width:2px,color:#f8fafc;
    classDef storage fill:#1e293b,stroke:#f43f5e,stroke-width:2px,color:#f8fafc;

    VSCode["VS Code (PenguinGit Lens Extension)"] <--> Socket["Unix Domain Socket / TCP"]
    Socket <--> Engine["PenguinGit Engine Daemon (penguingit-mcp)"]
    VSCode -.->|"Fallback (optional)"| LocalGit["Local git CLI (read-only)"]
    Engine <--> Git["Git Repository on Disk"]
    LocalGit <--> Git

    class VSCode client;
    class Socket transport;
    class Engine engine;
    class LocalGit transport;
    class Git storage;
```

---

## ⚙️ Configuration Settings

| Setting | Type | Default | Description |
|---|---|---|---|
| `penguingit.enableInlineBlame` | `boolean` | `true` | Show inline current-line blame ghost text |
| `penguingit.enableCodeLens` | `boolean` | `true` | Show GitLens-style file-level CodeLens (latest author and contributor count) |
| `penguingit.enableLocalGitFallback` | `boolean` | `true` | Fall back to local `git` CLI commands when PenguinGit Engine daemon is offline |
| `penguingit.ghostTextFormat` | `string` | `"${author}, ${age} • ${summary}"` | Ghost text template (`${author}`, `${age}`, `${summary}`, `${hash}`) |
| `penguingit.socketPath` | `string` | `""` | Override Unix socket path (empty uses `$XDG_RUNTIME_DIR/penguingit/penguingit-mcp.sock`) |
| `penguingit.tcpPort` | `number` | `34284` | TCP port for Windows loopback fallback |
| `penguingit.useTcp` | `boolean` | `false` | Force connection over TCP stream |

---

## 💻 Development & Packaging

1. Install dependencies:
   ```bash
   pnpm install
   ```
2. Build extension:
   ```bash
   pnpm build
   ```
3. Package `.vsix` release:
   ```bash
   pnpm package
   ```

---

## 📚 Documentation & Community

- 🏛️ [Architecture](docs/ARCHITECTURE.md) — Technical design, components, and shared engine model.
- 🤝 [Contributing Guidelines](docs/CONTRIBUTING.md) — Setup instructions, ground rules, and PR checklist.
- 🗺️ [Roadmap](docs/ROADMAP.md) — Multi-phase build plan and development milestones.
- 📜 [Changelog](docs/CHANGELOG.md) — Version history and release notes.
- 🛡️ [Security Policy](docs/SECURITY.md) — Vulnerability reporting and security design.
- 📜 [Code of Conduct](docs/CODE_OF_CONDUCT.md) — Community standards and enforcement policies.

---

## 📜 License

MIT © [Ayush Singh (@Ayush442842q)](https://github.com/Ayush442842q/PenguinGit-lens)

