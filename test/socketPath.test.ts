import { defaultSocketPath, resolveSocketPath } from '../src/socketPath';

describe('defaultSocketPath', () => {
  test('uses XDG_RUNTIME_DIR like the desktop app', () => {
    expect(defaultSocketPath({ XDG_RUNTIME_DIR: '/run/user/1000' })).toBe(
      '/run/user/1000/penguingit/penguingit-mcp.sock'
    );
  });

  test('ignores a relative XDG_RUNTIME_DIR and falls back to the config dir', () => {
    expect(defaultSocketPath({ XDG_RUNTIME_DIR: 'run', HOME: '/home/a' })).toBe(
      '/home/a/.config/penguingit/mcp.sock'
    );
  });

  test('honours XDG_CONFIG_HOME in the fallback', () => {
    expect(defaultSocketPath({ XDG_CONFIG_HOME: '/cfg' })).toBe('/cfg/penguingit/mcp.sock');
  });

  test('a configured path overrides the default', () => {
    expect(resolveSocketPath(' /custom.sock ')).toBe('/custom.sock');
    expect(resolveSocketPath('')).toBe(defaultSocketPath());
  });
});
