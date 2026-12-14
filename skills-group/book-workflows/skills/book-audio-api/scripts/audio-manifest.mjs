import { readFile } from 'node:fs/promises';
import path from 'node:path';
import * as util from 'node:util';
import { AudioError, readJson, sha256, workspaceFile } from './audio-files.mjs';

export const arkBase = 'https://ark.cn-beijing.volces.com/api/v3';
const defaultModel = 'doubao-seed-audio-1-5-261128';
const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/u;
const languagePattern = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/u;
const sampleRates = [8000, 16000, 24000, 32000, 44100, 48000];
export const maxOutputMs = 360_000;

function requireValue(test, message) {
  if (!test) throw new AudioError(message);
}

function integer(value, min, max, field) {
  const number = typeof value === 'string' && /^[0-9]+$/u.test(value) ? Number(value) : value;
  requireValue(Number.isInteger(number) && number >= min && number <= max, `Invalid ${field}.`);
  return number;
}

function decimal(value, field, max = 1_000_000) {
  const number = typeof value === 'string' && /^\d+(?:\.\d{1,6})?$/u.test(value) ? Number(value) : value;
  requireValue(typeof number === 'number' && number > 0 && number <= max, `Invalid ${field}.`);
  return number;
}

export function safeHttps(value) {
  if (typeof value !== 'string' || value !== value.trim()) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash;
  } catch {
    return false;
  }
}

async function readEnv(file, processEnv) {
  const location = path.resolve(file ?? '.env');
  let content;
  try {
    if (!file) await workspaceFile(process.cwd(), '.env');
    content = await readFile(location, 'utf8');
  } catch (error) {
    if (!file && error.code === 'ENOENT') return { env: processEnv, envFile: { path: location, exists: false } };
    if (error instanceof AudioError) throw error;
    throw new AudioError('Unable to read the selected dotenv file. See assets/.env.example for the expected keys.');
  }
  if (typeof util.parseEnv !== 'function') throw new AudioError('Dotenv files require Node.js 20.12 or newer.');
  return {
    env: { ...util.parseEnv(content), ...processEnv },
    envFile: { path: location, exists: true },
  };
}

function readMoney(env) {
  if (!env.BOOK_AUDIO_MAX_COST) return null;
  if (!(env.BOOK_AUDIO_PRICE_PER_MINUTE && env.BOOK_AUDIO_BILLING_STEP_SECONDS &&
      /^[A-Z]{3}$/u.test(env.BOOK_AUDIO_CURRENCY ?? ''))) {
    return { blocked: true };
  }
  const stepMs = integer(env.BOOK_AUDIO_BILLING_STEP_SECONDS, 1, 360, 'billing step') * 1000;
  const priceMicros = Math.round(decimal(env.BOOK_AUDIO_PRICE_PER_MINUTE, 'minute price') * 1_000_000);
  const limitMicros = Math.floor(decimal(env.BOOK_AUDIO_MAX_COST, 'cost limit') * 1_000_000);
  return { stepMs, priceMicros, limitMicros, currency: env.BOOK_AUDIO_CURRENCY };
}

function requestFor(segment, manifest, env) {
  const options = manifest.audio ?? {};
  const model = env.ARK_AUDIO_MODEL ?? defaultModel;
  const format = options.format ?? env.BOOK_AUDIO_FORMAT ?? 'mp3';
  const sampleRate = integer(options.sampleRate ?? env.BOOK_AUDIO_SAMPLE_RATE ?? 44100, 8000, 48000, 'sample rate');
  const watermark = options.watermark ?? true;
  const includeSubtitles = options.includeSubtitles ?? false;
  requireValue(/^(?:doubao-seed-audio-1-5-[0-9]+|ep-[a-zA-Z0-9-]+)$/u.test(model), 'Invalid Ark audio model or endpoint ID.');
  requireValue(format === 'mp3' && sampleRates.includes(sampleRate), 'The runner requires MP3 and a supported sample rate.');
  requireValue(typeof watermark === 'boolean' && typeof includeSubtitles === 'boolean', 'Invalid watermark or subtitle option.');

  const references = segment.referenceAudio ?? options.referenceAudio ?? [];
  requireValue(Array.isArray(references) && references.length <= 6, 'Expected at most six reference audios.');
  for (const reference of references) {
    requireValue(reference && typeof reference.url === 'string', 'Invalid reference audio.');
    if (!/^(?:speaker|file):\/\/[A-Za-z0-9_-]+$/u.test(reference.url)) {
      requireValue(safeHttps(reference.url) && typeof reference.version === 'string' && reference.version.trim(),
        'Reference audio URLs require HTTPS and a stable version or SHA-256.');
    }
  }
  const text = { type: 'text', text: segment.finalPrompt };
  const content = references.map(({ url }) => ({ type: 'audio_url', audio_url: { url }, role: 'reference_audio' }));
  const audioConfig = {
    sample_rate: sampleRate,
    speech_rate: integer(options.speechRate ?? 0, -50, 100, 'speech rate'),
    loudness_rate: integer(options.loudnessRate ?? 0, -50, 100, 'loudness rate'),
    pitch_rate: integer(options.pitchRate ?? 0, -12, 12, 'pitch rate'),
  };
  const body = { model, content: [...content, text], output_format: format, audio_config: audioConfig, watermark };
  if (includeSubtitles) body.include = ['subtitles.srt', 'subtitles.jsonl'];
  return { body, referenceVersions: references.map(reference => reference.version ?? null) };
}

export async function loadPlan(root, options, processEnv) {
  if (options.manifest.split('/')[0] === 'audio' && options.manifest.split('/')[1] === 'state') {
    throw new AudioError('The manifest cannot be stored in audio/state.');
  }
  const { file } = await workspaceFile(root, options.manifest);
  const manifest = await readJson(file, 'the audio manifest');
  requireValue(manifest?.schemaVersion === 1 && idPattern.test(manifest.splitVersion ?? '') &&
    Array.isArray(manifest.segments) && manifest.segments.length > 0, 'Invalid audio manifest version, splitVersion or segments.');
  // Legacy Ark manifests omit the provider. Never send an unresolved or mixed plan to Ark.
  for (const provider of [manifest.provider, manifest.audio?.provider, ...manifest.segments.map(segment => segment?.provider)]) {
    requireValue(provider === undefined || provider === 'seed-audio',
      'Ark requires a seed-audio manifest. Resolve the provider in book-audio first.');
  }
  const mode = manifest.audio?.mode ?? 'narration';
  requireValue(mode === 'narration', 'The runner implements narration mode.');
  const { env, envFile } = await readEnv(options.envFile, processEnv);
  requireValue(!env.ARK_BASE_URL || env.ARK_BASE_URL === arkBase, 'ARK_BASE_URL must be the official HTTPS Ark API base.');
  const configuredKey = env.ARK_API_KEY;
  const apiKey = typeof configuredKey === 'string' && /^[!-~]+$/u.test(configuredKey) ? configuredKey : null;
  const maxRequests = integer(manifest.maxRequests ?? env.BOOK_AUDIO_MAX_REQUESTS ?? 6, 1, 10_000, 'maxRequests');
  const maxEstimatedMinutes = manifest.maxEstimatedMinutes == null
    ? Infinity : decimal(manifest.maxEstimatedMinutes, 'maxEstimatedMinutes');
  const settings = {
    apiKey,
    envFile,
    maxRequests,
    maxEstimatedMinutes,
    money: readMoney(env),
    timeout: integer(env.BOOK_AUDIO_TIMEOUT_MS ?? 600_000, 1, 1_800_000, 'request timeout'),
    maxRetries: integer(env.BOOK_AUDIO_MAX_RETRIES ?? 2, 0, 5, 'retry count'),
  };

  const segments = [];
  const ids = new Set();
  const outputs = new Set();
  for (const segment of manifest.segments) {
    requireValue(segment && [segment.id, segment.articleId].every(value => typeof value === 'string' && idPattern.test(value)) &&
      typeof segment.language === 'string' && languagePattern.test(segment.language), 'Invalid segment, article or language ID.');
    const { id, language, output, finalPrompt, textPath } = segment;
    requireValue(Array.isArray(segment.unitIds) && segment.unitIds.length > 0 &&
      segment.unitIds.every(value => typeof value === 'string' && idPattern.test(value)), `Invalid unit IDs for ${id}.`);
    const [base, directory, filename, ...extra] = typeof output === 'string' ? output.split('/') : [];
    requireValue(base === 'audio' && directory === language && extra.length === 0 &&
      /^[A-Za-z0-9][A-Za-z0-9._-]{0,95}\.mp3$/u.test(filename ?? ''), `Invalid MP3 destination for ${id}.`);
    const outputKey = output.toLowerCase();
    requireValue(!ids.has(id.toLowerCase()) && !outputs.has(outputKey), 'Duplicate segment ID or destination.');
    ids.add(id.toLowerCase());
    outputs.add(outputKey);
    requireValue(typeof textPath === 'string' && /^audio\/text\/[A-Za-z0-9][A-Za-z0-9._-]*\.txt$/u.test(textPath),
      `Expected a reviewed reading text under audio/text for ${id}.`);
    const textFile = await workspaceFile(root, textPath);
    requireValue(textFile.exists, `Missing reading text for ${id}.`);
    const text = await readFile(textFile.file);
    const reading = text.toString('utf8').trim();
    requireValue(reading && segment.textSha256 === sha256(text), `Reading text checksum mismatch for ${id}.`);
    requireValue(typeof finalPrompt === 'string' && [...finalPrompt].length <= 10_000 && finalPrompt.includes(reading),
      `Prompt for ${id} must contain the exact reading text and fit within 10,000 characters.`);
    requireValue(typeof segment.estimatedSeconds === 'number', `Invalid estimated duration for ${id}.`);
    const estimatedSeconds = decimal(segment.estimatedSeconds, `estimated duration for ${id}`, 360);
    const { body, referenceVersions } = requestFor(segment, manifest, env);
    const fingerprint = sha256(JSON.stringify([
      id, segment.articleId, segment.unitIds, language, output, mode, manifest.splitVersion, segment.textSha256,
      body, referenceVersions,
    ]));
    segments.push({ id, language, output, estimatedSeconds, body, fingerprint });
  }

  for (const id of options.retrySegments ?? []) {
    requireValue(segments.some(segment => segment.id === id), 'Retry segment must exist in the current manifest.');
  }
  return { segments, settings };
}

export function calculateCost(money, attempts, newAttempts = 0) {
  if (!money || money.blocked) return null;
  const duration = (attempts ?? []).reduce((total, attempt) => {
    if (attempt.outcome === 'rejected') return total;
    const used = attempt.durationMs ?? maxOutputMs;
    return total + Math.ceil(used / money.stepMs) * money.stepMs;
  }, newAttempts * Math.ceil(maxOutputMs / money.stepMs) * money.stepMs);
  const costMicros = (BigInt(duration) * BigInt(money.priceMicros) + 59_999n) / 60_000n;
  return { amount: Number(costMicros) / 1_000_000, currency: money.currency, exceedsLimit: costMicros > BigInt(money.limitMicros) };
}
