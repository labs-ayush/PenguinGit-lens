import * as vscode from 'vscode';
import { EngineClient } from './engineClient';
import { getLocalBlame } from './localGitFallback';
import { BlameLine } from './utils';

interface CacheEntry {
  lines: BlameLine[];
  mtime: number;
}

/**
 * Shared blame cache and loader used by inline blame, commit hovers, and CodeLens.
 *
 * - Deduplicates concurrent in-flight requests for the same file so opening an
 *   editor triggers only one Engine IPC call (or local `git blame`).
 * - Falls back to local `git` CLI when the Engine daemon is offline and
 *   `penguingit.enableLocalGitFallback` is enabled.
 */
export class BlameService implements vscode.Disposable {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<BlameLine[]>>();
  private readonly cacheTtlMs = 10000;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly engineClient: EngineClient) {
    this.engineClient.on('repo-changed', this.onRepoChanged);

    this.disposables.push(
      vscode.workspace.onDidSaveTextDocument(() => {
        this.clear();
      }),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration('penguingit.enableLocalGitFallback')) {
          this.clear();
        }
      })
    );
  }

  private readonly onRepoChanged = (): void => {
    this.clear();
  };

  private getCacheKey(repoPath: string, relativePath: string): string {
    const key = `${repoPath}:${relativePath}`;
    return process.platform === 'win32' ? key.toLowerCase() : key;
  }

  public clear(): void {
    this.cache.clear();
  }

  public async getBlame(repoPath: string, relativePath: string): Promise<BlameLine[]> {
    const key = this.getCacheKey(repoPath, relativePath);
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.mtime < this.cacheTtlMs) {
      return cached.lines;
    }

    const existing = this.inFlight.get(key);
    if (existing) {
      return existing;
    }

    const request = this.fetchBlame(repoPath, relativePath)
      .then((lines) => {
        if (lines.length > 0) {
          this.cache.set(key, { lines, mtime: Date.now() });
        }
        return lines;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, request);
    return request;
  }

  private async fetchBlame(repoPath: string, relativePath: string): Promise<BlameLine[]> {
    if (this.engineClient.checkConnection()) {
      const result = await this.engineClient.callTool('git_blame', {
        repo_path: repoPath,
        file_path: relativePath,
      });
      return Array.isArray(result) ? result : [];
    }

    const config = vscode.workspace.getConfiguration('penguingit');
    if (config.get<boolean>('enableLocalGitFallback', true)) {
      return getLocalBlame(repoPath, relativePath);
    }

    return [];
  }

  public dispose(): void {
    this.engineClient.off('repo-changed', this.onRepoChanged);
    this.cache.clear();
    this.inFlight.clear();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
