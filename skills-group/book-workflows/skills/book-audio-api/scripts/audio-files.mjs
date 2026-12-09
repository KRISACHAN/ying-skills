import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { link, lstat, mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const ledgerPath = 'audio/state/ledger.json';

export class AudioError extends Error {}

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

export async function fileHash(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

export async function workspaceFile(root, relative, { createParents = false } = {}) {
  if (typeof relative !== 'string' ||
      !relative.split('/').every(part => /^[^\\/:\x00-\x1f\x7f]+$/u.test(part) && part !== '..' && part !== '.')) {
    throw new AudioError('Task file paths must be relative, inside the workspace.');
  }
  const parts = relative.split('/');
  let current = root;
  let exists = true;
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part);
    const last = index === parts.length - 1;
    let details = await lstat(current).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (!details && !last && createParents) {
      await mkdir(current, { mode: 0o700 }).catch(error => {
        if (error.code !== 'EEXIST') throw error;
      });
      details = await lstat(current);
    }
    if (details && (last ? !details.isFile() : !details.isDirectory())) {
      throw new AudioError('Expected ordinary workspace files and directories. Links are unsupported.');
    }
    exists = Boolean(details);
  }
  return { file: current, exists };
}

export async function readJson(file, label) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    throw new AudioError(`Unable to read valid JSON for ${label}.`);
  }
}

export async function saveLedger(root, ledger) {
  const { file } = await workspaceFile(root, ledgerPath, { createParents: true });
  const temporary = `${file}.${randomUUID()}.part`;
  try {
    const handle = await open(temporary, 'wx', 0o600);
    try {
      await handle.writeFile(JSON.stringify(ledger, null, 2) + '\n');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function withTaskLock(root, action) {
  const { file } = await workspaceFile(root, 'audio/state/run.lock', { createParents: true });
  const handle = await open(file, 'wx', 0o600).catch(error => {
    if (error.code !== 'EEXIST') throw error;
    throw new AudioError('Audio task is locked. Confirm the recorded process has stopped before removing audio/state/run.lock.');
  });
  try {
    await handle.writeFile(`${process.pid}\n`);
    return await action();
  } finally {
    await handle.close();
    await rm(file, { force: true });
  }
}

export async function inspectMp3(file) {
  try {
    await run('ffmpeg', ['-v', 'error', '-xerror', '-f', 'mp3', '-i', file, '-map', '0:a:0', '-f', 'null', '-'], {
      timeout: 60_000,
    });
    return 'decoded';
  } catch (error) {
    if (error.code === 'ENOENT') return 'decoder_unavailable';
    throw new AudioError('invalid_mp3');
  }
}

function checkType(response, format) {
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const allowed = {
    mp3: ['audio/mpeg', 'audio/mp3', 'audio/x-mpeg', 'audio/x-mp3'],
    srt: ['application/x-subrip', 'text/plain'],
    jsonl: ['application/json', 'application/jsonl', 'application/x-ndjson', 'text/plain'],
  };
  if (!response.body || (type && type !== 'application/octet-stream' && !allowed[format].includes(type))) {
    throw new AudioError('wrong_media_type');
  }
}

export async function downloadFile({ response, destination, format, inspect, saveReceipt }) {
  const temporary = `${destination}.${randomUUID()}.part`;
  const hash = createHash('sha256');
  let bytes = 0;
  const maxBytes = format === 'mp3' ? 32 * 1024 * 1024 : 4 * 1024 * 1024;
  const meter = new Transform({
    transform(chunk, encoding, callback) {
      bytes += chunk.length;
      if (bytes > maxBytes) return callback(new AudioError('artifact_too_large'));
      hash.update(chunk);
      callback(null, chunk);
    },
  });
  try {
    checkType(response, format);
    await pipeline(Readable.fromWeb(response.body), meter, createWriteStream(temporary, { flags: 'wx', mode: 0o600 }));
    if (!bytes) throw new AudioError('empty_artifact');
    let media;
    if (format === 'mp3') {
      const handle = await open(temporary, 'r');
      const header = Buffer.alloc(3);
      try {
        await handle.read(header);
      } finally {
        await handle.close();
      }
      if (header.toString() !== 'ID3' && (header[0] !== 0xff || (header[1] & 0xe0) !== 0xe0)) {
        throw new AudioError('invalid_mp3');
      }
      media = await inspect(temporary);
    }
    const receipt = { sha256: hash.digest('hex'), bytes, ...(media && { media }) };
    await saveReceipt(receipt);
    // Reserve the final path without overwriting a file created after the preflight check.
    await link(temporary, destination);
    return receipt;
  } finally {
    await rm(temporary, { force: true });
  }
}
