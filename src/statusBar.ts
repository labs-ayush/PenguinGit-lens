import * as vscode from 'vscode';
import { EngineClient } from './engineClient';

export class StatusBarManager implements vscode.Disposable {
  private statusBarItem: vscode.StatusBarItem;
  private engineClient: EngineClient;

  constructor(engineClient: EngineClient) {
    this.engineClient = engineClient;
    this.statusBarItem = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      200
    );

    this.statusBarItem.command = 'penguingit.showMenu';

    this.engineClient.on('connected', () => this.updateStatus(true));
    this.engineClient.on('disconnected', () => this.updateStatus(false));
    this.engineClient.on('reconnecting', () => this.updateStatus('reconnecting'));

    this.updateStatus(false);
    this.statusBarItem.show();
  }

  public updateStatus(status: boolean | 'reconnecting'): void {
    if (status === 'reconnecting') {
      this.statusBarItem.text = '$(sync~spin) Reconnecting...';
      this.statusBarItem.tooltip = 'Reconnecting to PenguinGit Engine...';
      this.statusBarItem.backgroundColor = undefined;
    } else if (status) {
      this.statusBarItem.text = '$(plug) PenguinGit: Connected';
      this.statusBarItem.tooltip = 'PenguinGit Engine is connected and active';
      this.statusBarItem.backgroundColor = undefined;
    } else {
      const config = vscode.workspace.getConfiguration('penguingit');
      const fallbackEnabled = config.get<boolean>('enableLocalGitFallback', true);
      if (fallbackEnabled) {
        this.statusBarItem.text = '$(git-branch) PenguinGit: Local Git';
        this.statusBarItem.tooltip = 'PenguinGit Engine offline — using local git CLI fallback';
        this.statusBarItem.backgroundColor = undefined;
      } else {
        this.statusBarItem.text = '$(plug) PenguinGit: Offline';
        this.statusBarItem.tooltip = 'Click to start PenguinGit Engine or check connection';
        this.statusBarItem.backgroundColor = new vscode.ThemeColor(
          'statusBarItem.warningBackground'
        );
      }
    }
  }

  public async showMenu(): Promise<void> {
    const isConnected = this.engineClient.checkConnection();
    const config = vscode.workspace.getConfiguration('penguingit');
    const blameOn = config.get<boolean>('enableInlineBlame', true);
    const codeLensOn = config.get<boolean>('enableCodeLens', true);

    const items: vscode.QuickPickItem[] = [
      {
        label: isConnected ? '$(check) Engine Connected' : '$(play) Start PenguinGit Engine',
        description: isConnected
          ? 'Engine is active and listening on socket'
          : 'Launch local daemon background process',
      },
      {
        label: '$(pulse) Check Connection Status',
        description: 'Verify connection to local daemon',
      },
      {
        label: '$(git-commit) Toggle Inline Blame',
        description: blameOn ? 'Currently enabled (Alt+B)' : 'Currently disabled (Alt+B)',
      },
      {
        label: '$(eye) Toggle Git CodeLens',
        description: codeLensOn ? 'Currently enabled (Shift+Alt+B)' : 'Currently disabled (Shift+Alt+B)',
      },
      {
        label: '$(desktop-download) Open Desktop App',
        description: 'Launch full PenguinGit Desktop GUI',
      },
    ];

    const selected = await vscode.window.showQuickPick(items, {
      placeHolder: 'PenguinGit Lens Options',
    });

    if (!selected) return;

    if (selected.label.includes('Start PenguinGit Engine')) {
      vscode.commands.executeCommand('penguingit.startEngine');
    } else if (selected.label.includes('Check Connection Status')) {
      vscode.commands.executeCommand('penguingit.checkStatus');
    } else if (selected.label.includes('Toggle Inline Blame')) {
      vscode.commands.executeCommand('penguingit.toggleInlineBlame');
    } else if (selected.label.includes('Toggle Git CodeLens')) {
      vscode.commands.executeCommand('penguingit.toggleCodeLens');
    } else if (selected.label.includes('Open Desktop App')) {
      vscode.commands.executeCommand('penguingit.openDesktop');
    }
  }

  public dispose(): void {
    this.statusBarItem.dispose();
  }
}
