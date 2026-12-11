import * as os from 'os';
import * as path from 'path';

/**
 * Default engine socket path. Mirrors get_mcp_socket_path() in the desktop app
 * (src-tauri/src/core/mcp_event.rs) so both sides meet without any setting.
 *
 *   1. $XDG_RUNTIME_DIR/penguingit/penguingit-mcp.sock (absolute dir only)
 *   2. $XDG_CONFIG_HOME (or ~/.config)/penguingit/mcp.sock
 */
export function defaultSocketPath(env: NodeJS.ProcessEnv = process.env): string {
  const runtimeDir = env.XDG_RUNTIME_DIR;
  if (runtimeDir && path.isAbsolute(runtimeDir)) {
    return path.join(runtimeDir, 'penguingit', 'penguingit-mcp.sock');
  }
  const configHome = env.XDG_CONFIG_HOME || path.join(env.HOME || os.homedir(), '.config');
  return path.join(configHome, 'penguingit', 'mcp.sock');
}

/** The configured path if set, otherwise the app's default. */
export function resolveSocketPath(configured: string | undefined): string {
  const trimmed = configured?.trim();
  return trimmed ? trimmed : defaultSocketPath();
}
