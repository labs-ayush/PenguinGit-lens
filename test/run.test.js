const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

const { defaultSocketPath, resolveSocketPath } = require('../dist/socketPath');
const { findGitRepoPath, formatRelativeTime, escapeMarkdown } = require('../dist/utils');
const {
  parseBlamePorcelain,
  parseGitLog,
  getLocalBlame,
  getLocalLog,
  getLocalFileHistory,
} = require('../dist/localGitFallback');
const { EngineClient } = require('../dist/engineClient');

function createCrashingServer(socketPath) {
  return new Promise((resolve, reject) => {
    const server = net.createServer((conn) => {
      setImmediate(() => conn.destroy());
    });
    server.listen(socketPath, () => resolve(server));
    server.on('error', reject);
  });
}

function createHandshakeThenCrashServer(socketPath) {
  return new Promise((resolve, reject) => {
    const server = net.createServer((conn) => {
      let buffer = '';
      let handshakeDone = false;

      conn.on('data', (chunk) => {
        buffer += chunk.toString('utf-8');
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line.trim());
            if (!handshakeDone && msg.method === 'initialize') {
              conn.write(
                JSON.stringify({
                  jsonrpc: '2.0',
                  id: msg.id,
                  result: { protocolVersion: '2024-11-05', capabilities: {} },
                }) + '\n'
              );
            } else if (msg.method === 'notifications/initialized') {
              handshakeDone = true;
            } else if (handshakeDone) {
              setTimeout(() => conn.destroy(), 20);
            }
          } catch {
            // ignore malformed lines
          }
        }
      });
    });

    server.listen(socketPath, () => resolve(server));
    server.on('error', reject);
  });
}

describe('socketPath', () => {
  test('uses XDG_RUNTIME_DIR like the desktop app', () => {
    assert.equal(
      defaultSocketPath({ XDG_RUNTIME_DIR: '/run/user/1000' }),
      '/run/user/1000/penguingit/penguingit-mcp.sock'
    );
  });

  test('ignores a relative XDG_RUNTIME_DIR and falls back to config dir', () => {
    assert.equal(
      defaultSocketPath({ XDG_RUNTIME_DIR: 'run', HOME: '/home/a' }),
      '/home/a/.config/penguingit/mcp.sock'
    );
  });

  test('honours XDG_CONFIG_HOME in the fallback', () => {
    assert.equal(
      defaultSocketPath({ XDG_CONFIG_HOME: '/cfg' }),
      '/cfg/penguingit/mcp.sock'
    );
  });

  test('a configured path overrides the default', () => {
    assert.equal(resolveSocketPath(' /custom.sock '), '/custom.sock');
    assert.equal(resolveSocketPath(''), defaultSocketPath());
  });
});

describe('utils', () => {
  test('findGitRepoPath locates enclosing repository root', () => {
    const repo = findGitRepoPath(path.join(process.cwd(), 'src', 'extension.ts'));
    assert.equal(repo, process.cwd());
  });

  test('formatRelativeTime handles invalid and recent timestamps', () => {
    assert.equal(formatRelativeTime(0), 'unknown');
    assert.equal(formatRelativeTime(NaN), 'unknown');
    const now = Math.floor(Date.now() / 1000);
    assert.equal(formatRelativeTime(now - 10), 'just now');
    assert.equal(formatRelativeTime(now - 120), '2m ago');
    assert.equal(formatRelativeTime(now - 7200), '2h ago');
  });

  test('escapeMarkdown escapes special formatting characters', () => {
    assert.equal(escapeMarkdown('fix *bold* [link](url)'), 'fix \\*bold\\* \\[link\\]\\(url\\)');
    assert.equal(escapeMarkdown(''), '');
  });
});

describe('localGitFallback parsers', () => {
  test('parseBlamePorcelain parses commit metadata and line content', () => {
    const sample = [
      '0123456789abcdef0123456789abcdef01234567 1 1 1',
      'author Ada Lovelace',
      'author-mail <ada@example.com>',
      'author-time 1700000000',
      'summary feat: add analytical engine',
      '\tconsole.log("hi");',
      '0123456789abcdef0123456789abcdef01234567 2 2 1',
      '\tconsole.log("bye");',
    ].join('\n');

    const lines = parseBlamePorcelain(sample);
    assert.equal(lines.length, 2);
    assert.equal(lines[0].authorName, 'Ada Lovelace');
    assert.equal(lines[0].authorEmail, 'ada@example.com');
    assert.equal(lines[0].summary, 'feat: add analytical engine');
    assert.equal(lines[0].content, 'console.log("hi");');
    assert.equal(lines[1].lineNumber, 2);
    assert.equal(lines[1].authorName, 'Ada Lovelace');
  });

  test('parseGitLog parses refs, parents, and subject with separator', () => {
    const F = '\x1f';
    const R = '\x1e';
    const sample =
      [
        'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        'aaaaaaa',
        'Grace Hopper',
        'grace@example.com',
        '1700000000',
        'bbbbbbb ccccccc',
        'HEAD -> main, origin/main',
        'Merge branch feature',
      ].join(F) + R;

    const commits = parseGitLog(sample);
    assert.equal(commits.length, 1);
    assert.equal(commits[0].shortHash, 'aaaaaaa');
    assert.deepEqual(commits[0].parents, ['bbbbbbb', 'ccccccc']);
    assert.deepEqual(commits[0].refs, ['HEAD -> main', 'origin/main']);
    assert.equal(commits[0].subject, 'Merge branch feature');
  });

  test('reads log, file history, and blame from current repository', async () => {
    const repo = process.cwd();
    const commits = await getLocalLog(repo, 5);
    assert.ok(commits.length > 0 && commits.length <= 5);
    assert.equal(commits[0].hash.length, 40);

    const history = await getLocalFileHistory(repo, 'package.json', 5);
    assert.ok(history.length > 0);

    const blame = await getLocalBlame(repo, 'src/socketPath.ts');
    assert.ok(blame.length > 0);
  });
});

describe('EngineClient — socket close rejects pending requests', () => {
  test('connect() resolves false when socket closes during initialization', async () => {
    const socketPath = path.join(os.tmpdir(), `penguingit-test-a-${process.pid}-${Date.now()}.sock`);
    const server = await createCrashingServer(socketPath);
    try {
      const client = new EngineClient({ socketPath, useTcp: false, autoReconnect: false });
      const result = await client.connect();
      assert.equal(result, false);
    } finally {
      await new Promise((res) => server.close(() => res()));
      try { fs.unlinkSync(socketPath); } catch { /* already gone */ }
    }
  });

  test('in-flight sendRequest() rejects when daemon crashes mid-request', async () => {
    const socketPath = path.join(os.tmpdir(), `penguingit-test-b-${process.pid}-${Date.now()}.sock`);
    const server = await createHandshakeThenCrashServer(socketPath);
    try {
      const client = new EngineClient({ socketPath, useTcp: false, autoReconnect: false });
      const connected = await client.connect();
      assert.equal(connected, true);

      await assert.rejects(
        () => client.sendRequest('tools/call', { name: 'git_blame', arguments: {} }),
        /connection closed unexpectedly/i
      );
    } finally {
      await new Promise((res) => server.close(() => res()));
      try { fs.unlinkSync(socketPath); } catch { /* already gone */ }
    }
  });

  test('multiple in-flight requests all reject on socket close', async () => {
    const socketPath = path.join(os.tmpdir(), `penguingit-test-c-${process.pid}-${Date.now()}.sock`);
    const server = await createHandshakeThenCrashServer(socketPath);
    try {
      const client = new EngineClient({ socketPath, useTcp: false, autoReconnect: false });
      await client.connect();

      const results = await Promise.allSettled([
        client.sendRequest('tools/call', { name: 'git_blame', arguments: {} }),
        client.sendRequest('tools/call', { name: 'git_log', arguments: {} }),
        client.sendRequest('tools/call', { name: 'git_status', arguments: {} }),
      ]);

      for (const r of results) {
        assert.equal(r.status, 'rejected');
        assert.match(r.reason.message, /connection closed unexpectedly/i);
      }
    } finally {
      await new Promise((res) => server.close(() => res()));
      try { fs.unlinkSync(socketPath); } catch { /* already gone */ }
    }
  });
});
