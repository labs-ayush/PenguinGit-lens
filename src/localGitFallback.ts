import { execFile } from 'child_process';
import { BlameLine } from './utils';

export interface LocalCommitItem {
  hash: string;
  shortHash: string;
  authorName: string;
  authorEmail: string;
  timestamp: number;
  parents: string[];
  refs: string[];
  subject: string;
}

export interface LocalFileHistoryCommit {
  hash: string;
  shortHash: string;
  authorName: string;
  timestamp: number;
  subject: string;
  parents: string[];
}

const MAX_BUFFER_BYTES = 16 * 1024 * 1024;
const FIELD_SEP = '\x1f';
const RECORD_SEP = '\x1e';

function runGit(repoPath: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      args,
      { cwd: repoPath, maxBuffer: MAX_BUFFER_BYTES, windowsHide: true },
      (err, stdout) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(stdout);
      }
    );
  });
}

/**
 * Parses `git blame --line-porcelain` output into BlameLine records.
 */
export function parseBlamePorcelain(output: string): BlameLine[] {
  if (!output) return [];

  const lines = output.split(/\r?\n/);
  const result: BlameLine[] = [];
  const commitMeta = new Map<
    string,
    { authorName: string; authorEmail?: string; timestamp: number; summary: string }
  >();

  let currentHash = '';
  let currentLineNumber = 0;

  for (const line of lines) {
    if (!line) continue;

    if (line.startsWith('\t')) {
      const meta = commitMeta.get(currentHash) ?? {
        authorName: 'Unknown',
        timestamp: 0,
        summary: '',
      };
      result.push({
        hash: currentHash,
        authorName: meta.authorName,
        authorEmail: meta.authorEmail,
        timestamp: meta.timestamp,
        lineNumber: currentLineNumber,
        content: line.slice(1),
        summary: meta.summary,
      });
      continue;
    }

    const headerMatch = line.match(/^([0-9a-f]{40})\s+\d+\s+(\d+)/);
    if (headerMatch) {
      currentHash = headerMatch[1];
      currentLineNumber = Number(headerMatch[2]);
      if (!commitMeta.has(currentHash)) {
        commitMeta.set(currentHash, { authorName: 'Unknown', timestamp: 0, summary: '' });
      }
      continue;
    }

    const meta = commitMeta.get(currentHash);
    if (!meta) continue;

    if (line.startsWith('author ')) {
      meta.authorName = line.slice('author '.length).trim();
    } else if (line.startsWith('author-mail ')) {
      meta.authorEmail = line.slice('author-mail '.length).trim().replace(/^<|>$/g, '');
    } else if (line.startsWith('author-time ')) {
      meta.timestamp = Number(line.slice('author-time '.length).trim()) || 0;
    } else if (line.startsWith('summary ')) {
      meta.summary = line.slice('summary '.length);
    }
  }

  return result;
}

/**
 * Parses custom-delimited `git log` output into structured commit records.
 */
export function parseGitLog(output: string): LocalCommitItem[] {
  if (!output) return [];

  const records = output.split(RECORD_SEP);
  const commits: LocalCommitItem[] = [];

  for (const rawRecord of records) {
    const record = rawRecord.replace(/^\r?\n+/, '');
    if (!record.trim()) continue;

    const parts = record.split(FIELD_SEP);
    if (parts.length < 7) continue;

    const [hash, shortHash, authorName, authorEmail, timestampStr, parentsStr, refsStr, ...subjectParts] =
      parts;
    const subject = subjectParts.join(FIELD_SEP).trim();
    const parents = parentsStr.trim() ? parentsStr.trim().split(/\s+/) : [];
    const refs = refsStr
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean);

    commits.push({
      hash: hash.trim(),
      shortHash: shortHash.trim() || hash.trim().substring(0, 7),
      authorName: authorName.trim() || 'Unknown',
      authorEmail: authorEmail.trim(),
      timestamp: Number(timestampStr.trim()) || 0,
      parents,
      refs,
      subject,
    });
  }

  return commits;
}

export async function getLocalBlame(repoPath: string, relativeFilePath: string): Promise<BlameLine[]> {
  const output = await runGit(repoPath, ['blame', '--line-porcelain', '--', relativeFilePath]);
  return parseBlamePorcelain(output);
}

export async function getLocalLog(repoPath: string, limit: number = 50): Promise<LocalCommitItem[]> {
  const safeLimit = Math.max(1, Math.min(limit, 500));
  const format = `%H${FIELD_SEP}%h${FIELD_SEP}%an${FIELD_SEP}%ae${FIELD_SEP}%at${FIELD_SEP}%P${FIELD_SEP}%D${FIELD_SEP}%s${RECORD_SEP}`;
  const output = await runGit(repoPath, ['log', '--all', `-n`, String(safeLimit), `--format=${format}`]);
  return parseGitLog(output);
}

export async function getLocalFileHistory(
  repoPath: string,
  relativeFilePath: string,
  limit: number = 50
): Promise<LocalFileHistoryCommit[]> {
  const safeLimit = Math.max(1, Math.min(limit, 500));
  const format = `%H${FIELD_SEP}%h${FIELD_SEP}%an${FIELD_SEP}%ae${FIELD_SEP}%at${FIELD_SEP}%P${FIELD_SEP}%D${FIELD_SEP}%s${RECORD_SEP}`;
  const output = await runGit(repoPath, [
    'log',
    '--follow',
    '-n',
    String(safeLimit),
    `--format=${format}`,
    '--',
    relativeFilePath,
  ]);
  return parseGitLog(output).map((c) => ({
    hash: c.hash,
    shortHash: c.shortHash,
    authorName: c.authorName,
    timestamp: c.timestamp,
    subject: c.subject,
    parents: c.parents,
  }));
}
