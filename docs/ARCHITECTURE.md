# Architecture of PenguinGit Lens

This document explains the technical design and architectural boundaries of **PenguinGit Lens**, a lightweight, high-performance VS Code extension companion to the **PenguinGit** ecosystem.

## High-Level Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                 VS Code Extension Host                       │
│                                                             │
│  ┌──────────────────┐  ┌──────────────────┐  ┌───────────┐  │
│  │ Inline Blame     │  │ Commit Hover     │  │ Commit    │  │
│  │ Decorator        │  │ Provider         │  │ Graph     │  │
│  └────────┬─────────┘  └────────┬─────────┘  └─────┬─────┘  │
│           │                     │                  │        │
│           └─────────────────────┼──────────────────┘        │
│                                 ▼                           │
│                      EngineClient (IPC)                     │
└─────────────────────────────────┬───────────────────────────┘
                                  │
                       Unix Domain Socket / TCP
                                  │
┌─────────────────────────────────▼───────────────────────────┐
│              PenguinGit Engine Daemon (Rust / MCP)          │
│                                                             │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  System Git Process Runner & File System Watcher       │  │
│  └───────────────────────────────────────────────────────┘  │
└─────────────────────────────────┬───────────────────────────┘
                                  │
                          Target Git Repository
```

## Shared Engine Model

Unlike standalone VS Code extensions that spawn redundant `git` subprocesses or bundle heavy node-based git parsers, **PenguinGit Lens** relies on a daemonized, shared engine architecture:

1. **PenguinGit Engine Daemon**: Rust-powered core server (`penguingit-mcp`) handling system git subprocess execution, caching, lane layout computation, and filesystem watching.
2. **IPC Transport**: Unix Domain Socket (`$XDG_RUNTIME_DIR/penguingit/penguingit-mcp.sock`) on Linux/macOS or TCP (`127.0.0.1:34284`) on Windows and fallback environments.
3. **Thin VS Code Extension**: TypeScript-based extension host UI layer focused purely on editor integrations, text decorations, hover cards, CodeLens, webview panels, and tree views — with an optional read-only local `git` CLI fallback (`src/localGitFallback.ts`) when the daemon is offline.

## Component Breakdown

- **EngineClient (`src/engineClient.ts`)**: Manages the socket/TCP connection lifecycle, automated reconnects with exponential backoff, JSON-RPC 2.0 payload serialization, and event subscription.
- **BlameService (`src/blameService.ts`)**: Shared TTL cache and in-flight request deduplicator used by inline blame, commit hovers, and CodeLens.
- **Local Git Fallback (`src/localGitFallback.ts`)**: Safe, read-only `child_process.execFile` fallback for `git blame`, `git log`, and `git log --follow` when the Engine daemon is offline.
- **Inline Blame (`src/blameDecorator.ts`)**: Listens to active text editor selection events and renders current-line blame ghost text annotations.
- **Git CodeLens (`src/codeLensProvider.ts`)**: Displays file-level latest commit and contributor count lenses at the top of editors.
- **Hover Provider (`src/hoverProvider.ts`)**: Generates Markdown-formatted hover popups containing author details, commit hashes, relative age, and `git:` diff action links.
- **Commit Graph Webview (`src/graphWebviewProvider.ts`)**: Responsive webview panel rendering the visual DAG commit graph with branch lanes, live search/filter, click-to-filter chips, and pagination.
- **File History (`src/fileHistoryProvider.ts`)**: Tree view panel tracking file revision history across renames.

## Key Design Principles

1. **Zero-Lag Editor Performance**: Heavy operations (DAG lane layout calculation, file diff parsing) occur inside the background Rust daemon, keeping the VS Code UI thread smooth.
2. **Offline-First & Privacy-Focused**: No telemetry or external server dependencies. All communication is strictly local machine IPC.
3. **Resilient Reconnection**: If the PenguinGit Engine restarts or starts after VS Code, the extension automatically reconnects without requiring editor reload.
