import * as vscode from 'vscode';
import * as path from 'path';
import { EngineClient } from './engineClient';
import { getLocalBlame } from './localGitFallback';
import { BlameLine, findGitRepoPath, formatRelativeTime } from './utils';

/**
 * Provides GitLens-style file-level CodeLens annotations at the top of editors:
 * - Most recent commit author & relative time (clickable to view file history)
 * - Unique contributor summary (when more than one author has touched the file)
 */
export class GitCodeLensProvider implements vscode.CodeLensProvider, vscode.Disposable {
  private _onDidChangeCodeLenses = new vscode.EventEmitter<void>();
  public readonly onDidChangeCodeLenses = this._onDidChangeCodeLenses.event;

  private engineClient: EngineClient;
  private cache = new Map<string, { lines: BlameLine[]; mtime: number }>();
  private readonly CACHE_TTL_MS = 10000;
  private disposables: vscode.Disposable[] = [];

  constructor(engineClient: EngineClient) {
    this.engineClient = engineClient;

    this.engineClient.on('repo-changed', () => {
      this.cache.clear();
      this._onDidChangeCodeLenses.fire();
    });

    this.disposables.push(
      this._onDidChangeCodeLenses,
      vscode.workspace.onDidSaveTextDocument(() => {
        this.cache.clear();
        this._onDidChangeCodeLenses.fire();
      }),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (
          e.affectsConfiguration('penguingit.enableCodeLens') ||
          e.affectsConfiguration('penguingit.enableLocalGitFallback')
        ) {
          this.cache.clear();
          this._onDidChangeCodeLenses.fire();
        }
      })
    );
  }

  public refresh(): void {
    this.cache.clear();
    this._onDidChangeCodeLenses.fire();
  }

  public async provideCodeLenses(
    document: vscode.TextDocument,
    _token: vscode.CancellationToken
  ): Promise<vscode.CodeLens[]> {
    if (document.uri.scheme !== 'file' || document.isUntitled || document.lineCount === 0) {
      return [];
    }

    const config = vscode.workspace.getConfiguration('penguingit');
    if (!config.get<boolean>('enableCodeLens', true)) {
      return [];
    }

    const filePath = document.uri.fsPath;
    const repoPath = findGitRepoPath(filePath);
    if (!repoPath) return [];

    const relativePath = path.relative(repoPath, filePath);

    try {
      const blameLines = await this.getBlameData(repoPath, relativePath, config);
      if (blameLines.length === 0) return [];

      const committed = blameLines.filter((l) => !l.hash.split('').every((c) => c === '0'));
      if (committed.length === 0) return [];

      let latest = committed[0];
      const authors = new Map<string, number>();

      for (const line of committed) {
        if (line.timestamp > latest.timestamp) {
          latest = line;
        }
        authors.set(line.authorName, (authors.get(line.authorName) ?? 0) + 1);
      }

      const topRange = new vscode.Range(0, 0, 0, 0);
      const age = formatRelativeTime(latest.timestamp);
      const shortHash = latest.hash.substring(0, 7);

      const lenses: vscode.CodeLens[] = [
        new vscode.CodeLens(topRange, {
          title: `$(git-commit) ${latest.authorName}, ${age} (${shortHash})`,
          tooltip: `${latest.summary}\nClick to view file history`,
          command: 'penguingit.viewFileHistory',
          arguments: [document.uri],
        }),
      ];

      if (authors.size > 1) {
        const sortedAuthors = [...authors.entries()].sort((a, b) => b[1] - a[1]);
        const primary = sortedAuthors[0][0];
        const othersCount = authors.size - 1;
        lenses.push(
          new vscode.CodeLens(topRange, {
            title: `$(organization) ${authors.size} authors (${primary} and ${othersCount} other${othersCount > 1 ? 's' : ''})`,
            tooltip: sortedAuthors.map(([name, count]) => `${name}: ${count} lines`).join('\n'),
            command: 'penguingit.viewFileHistory',
            arguments: [document.uri],
          })
        );
      }

      return lenses;
    } catch {
      return [];
    }
  }

  private async getBlameData(
    repoPath: string,
    relativePath: string,
    config: vscode.WorkspaceConfiguration
  ): Promise<BlameLine[]> {
    const key = process.platform === 'win32'
      ? `${repoPath}:${relativePath}`.toLowerCase()
      : `${repoPath}:${relativePath}`;
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.mtime < this.CACHE_TTL_MS) {
      return cached.lines;
    }

    let lines: BlameLine[] = [];
    if (this.engineClient.checkConnection()) {
      const result = await this.engineClient.callTool('git_blame', {
        repo_path: repoPath,
        file_path: relativePath,
      });
      if (Array.isArray(result)) {
        lines = result;
      }
    } else if (config.get<boolean>('enableLocalGitFallback', true)) {
      lines = await getLocalBlame(repoPath, relativePath);
    }

    if (lines.length > 0) {
      this.cache.set(key, { lines, mtime: Date.now() });
    }
    return lines;
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables = [];
  }
}
