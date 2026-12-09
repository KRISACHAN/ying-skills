import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import {
  AudioError, downloadFile, fileHash, inspectMp3, ledgerPath, readJson, saveLedger,
  withTaskLock, workspaceFile,
} from './audio-files.mjs';
import { arkBase, calculateCost, loadPlan, maxOutputMs, safeHttps } from './audio-manifest.mjs';

const endpoint = `${arkBase}/contents/generations`;
const usageValue = (value, limit) => Number.isInteger(value) && value > 0 && value <= limit ? value : null;

async function loadLedger(root, maxRequests) {
  const { file, exists } = await workspaceFile(root, ledgerPath);
  const ledger = exists ? await readJson(file, 'the task submission ledger') : {
    schemaVersion: 1, authorizedMaxRequests: maxRequests, attempts: [],
  };
  if (ledger?.schemaVersion !== 1 || !validLimit(ledger.authorizedMaxRequests) || !Array.isArray(ledger.attempts)) {
    throw new AudioError('Invalid task ledger. Preserve it and resolve the state before submitting again.');
  }
  return ledger;
}

function validLimit(value) {
  return Number.isInteger(value) && value >= 1 && value <= 10_000;
}

function readGeneration(data, destinations) {
  const { audios, subtitles } = data?.content ?? {};
  if (data?.error || (data?.output_format && data.output_format !== 'mp3') ||
      !Array.isArray(audios) || audios.length !== 1 || !safeHttps(audios[0]?.url)) {
    throw new AudioError('invalid_generation_response');
  }
  const artifacts = [{ ...destinations.mp3, url: audios[0].url }];
  for (const format of ['srt', 'jsonl']) {
    const subtitle = Array.isArray(subtitles) && subtitles.find(item => item?.format === format && safeHttps(item.url));
    if (subtitle) artifacts.push({ ...destinations[format], url: subtitle.url });
  }
  return {
    artifacts,
    requestId: typeof data.id === 'string' && /^[A-Za-z0-9_-]{1,120}$/u.test(data.id) ? data.id : null,
    durationMs: usageValue(data.usage?.duration_ms, maxOutputMs),
    finalDurationMs: usageValue(data.usage?.final_duration_ms, maxOutputMs + 60_000),
  };
}

async function cancelBody(response) {
  await response.body?.cancel().catch(() => {});
}

function delayFor(response, retry) {
  const value = response?.headers.get('retry-after');
  if (!value) return 500 * (2 ** retry);
  const milliseconds = /^\d+$/u.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isNaN(milliseconds) ? 500 * (2 ** retry) : Math.max(0, milliseconds);
}

async function destinationFor(root, output, fingerprint, attemptNumber) {
  const original = await workspaceFile(root, output, { createParents: true });
  if (!original.exists) return output;
  const extension = path.posix.extname(output);
  const variant = `${output.slice(0, -extension.length)}--${fingerprint.slice(0, 10)}-${attemptNumber}${extension}`;
  if ((await workspaceFile(root, variant)).exists) throw new AudioError('Alternate audio output already exists. Preserve it before resuming.');
  return variant;
}

async function sendOnce(context, segment, destinations, retry) {
  const { ledger, root, settings, fetch } = context;
  const attempt = {
    id: segment.id, fingerprint: segment.fingerprint, status: 'submitting', date: new Date().toISOString(),
  };
  ledger.attempts.push(attempt);
  await saveLedger(root, ledger);
  let response;
  let delay;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${settings.apiKey}` },
      body: JSON.stringify(segment.body),
      signal: AbortSignal.timeout(settings.timeout),
    });
    if (response.ok) {
      Object.assign(attempt, readGeneration(await response.json(), destinations), {
        status: 'generated', outcome: 'accepted',
      });
    } else {
      const rejected = response.status >= 400 && response.status < 500 && ![408, 409].includes(response.status);
      attempt.status = rejected ? 'failed' : 'unknown';
      if (rejected) attempt.outcome = 'rejected';
      attempt.error = `ark_http_${response.status}`;
      if (response.status === 429) delay = delayFor(response, retry);
      await cancelBody(response);
    }
  } catch (error) {
    attempt.status = 'unknown';
    attempt.error = error instanceof AudioError ? 'invalid_generation_response' : 'submission_unconfirmed';
  }
  await saveLedger(root, ledger);
  return { attempt, delay };
}

async function downloadArtifact(context, artifact) {
  const { root, ledger, settings, fetch, inspect, sleep } = context;
  const { file, exists } = await workspaceFile(root, artifact.path, { createParents: true });
  if (exists) {
    if (artifact.sha256 && await fileHash(file) === artifact.sha256) {
      delete artifact.url;
      return;
    }
    throw new AudioError('output_conflict');
  }
  if (artifact.unavailable || !safeHttps(artifact.url)) throw new AudioError('download_unavailable');

  for (let retry = 0; retry <= settings.maxRetries; retry++) {
    let response;
    let delay;
    try {
      response = await fetch(artifact.url, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(settings.timeout),
      });
      if (response.ok) {
        await downloadFile({
          response, destination: file, format: artifact.format, inspect,
          saveReceipt: async receipt => {
            Object.assign(artifact, receipt);
            await saveLedger(root, ledger);
          },
        });
        delete artifact.url;
        return;
      }
      await cancelBody(response);
      if ([401, 403, 404, 410].includes(response.status)) {
        artifact.unavailable = true;
        delete artifact.url;
        throw new AudioError('download_unavailable');
      }
      if (response.status === 429 || response.status >= 500) delay = delayFor(response, retry);
      else throw new AudioError('download_rejected');
    } catch (error) {
      if (error instanceof AudioError) {
        if (response?.body && !response.bodyUsed) await cancelBody(response);
        throw error;
      }
      if (error.code === 'EEXIST') throw new AudioError('output_conflict');
      delay = delayFor(null, retry);
    }
    if (retry === settings.maxRetries || delay > 60_000) throw new AudioError('download_interrupted');
    await sleep(delay);
  }
}

async function finishDownloads(context, attempt) {
  for (const artifact of attempt.artifacts) {
    try {
      await downloadArtifact(context, artifact);
      delete artifact.error;
    } catch (error) {
      if (!(error instanceof AudioError)) throw error;
      artifact.error = error.message;
    }
    await saveLedger(context.root, context.ledger);
  }
  attempt.status = attempt.artifacts.some(artifact => artifact.error) ? 'generated' : 'downloaded';
  await saveLedger(context.root, context.ledger);
}

async function artifactReady(root, artifact) {
  const { file, exists } = await workspaceFile(root, artifact.path);
  return exists && artifact.sha256 && await fileHash(file) === artifact.sha256;
}

async function selectWork(root, segment, ledger, retrySegments) {
  const latest = ledger.attempts.findLast(entry => entry.id === segment.id);
  const matching = ledger.attempts.findLast(entry => entry.fingerprint === segment.fingerprint);
  const retryAuthorized = retrySegments.includes(segment.id);
  if (matching?.artifacts?.length) {
    const ready = await Promise.all(matching.artifacts.map(artifact => artifactReady(root, artifact)));
    if (ready.every(Boolean) && matching.status === 'downloaded') return { segment, attempt: matching, action: 'cached' };
    const canRecover = matching.artifacts.some((artifact, index) => {
      if (ready[index] || !safeHttps(artifact.url) || artifact.error === 'output_conflict') return false;
      return !retryAuthorized || !artifact.error || artifact.error === 'download_interrupted';
    });
    if (canRecover || ready.every(Boolean)) return { segment, attempt: matching, action: 'download' };
  }
  const ambiguous = ['submitting', 'unknown'].includes(latest?.status);
  if (!retryAuthorized && (matching || ambiguous)) {
    const reason = ambiguous ? 'submission_unconfirmed' : 'existing_attempt_requires_review';
    return { segment, attempt: ambiguous ? latest : matching, action: 'blocked', reason };
  }
  return { segment, action: 'submit' };
}

function describe(entry) {
  const { segment, attempt, action, reason } = entry;
  const status = attempt?.status === 'submitting' ? 'unknown' : attempt?.status ?? 'planned';
  const expectsSubtitles = segment.body.include?.length > 0;
  const record = {
    id: segment.id,
    language: segment.language,
    estimatedSeconds: segment.estimatedSeconds,
    action,
    status,
    output: segment.output,
    ...(reason && { reason }),
  };
  if (attempt) {
    record.requestId = attempt.requestId;
    record.billableDurationMs = attempt.durationMs;
    record.finalDurationMs = attempt.finalDurationMs;
    record.error = attempt.error;
    record.artifacts = attempt.artifacts?.map(({ path, format, sha256, bytes, media, error }) =>
      ({ path, format, sha256, bytes, media, error }));
    if (attempt.artifacts?.length) {
      record.contentReview = 'pending';
      if (expectsSubtitles) {
        record.missingSubtitles = ['srt', 'jsonl'].filter(format => !attempt.artifacts.some(artifact => artifact.format === format));
      }
    }
  }
  return record;
}

function budgetBlock(settings, ledger, limit, newAttempts) {
  if (!newAttempts) return null;
  if (ledger.attempts.length + newAttempts > limit) return 'request_budget_exhausted';
  if (settings.money?.blocked) return 'missing_cost_configuration';
  if (calculateCost(settings.money, ledger.attempts, newAttempts)?.exceedsLimit) return 'cost_budget_exhausted';
  return null;
}

async function submitSegment(context, entry, remaining) {
  const { root, ledger, settings, limit, sleep } = context;
  const { segment } = entry;
  const fileNumber = ledger.attempts.length + 1;
  const mp3 = await destinationFor(root, segment.output, segment.fingerprint, fileNumber);
  const destinations = { mp3: { path: mp3, format: 'mp3' } };
  for (const format of ['srt', 'jsonl']) {
    const subtitlePath = await destinationFor(root, `audio/subtitles/${segment.id}.${format}`, segment.fingerprint, fileNumber);
    destinations[format] = { path: subtitlePath, format };
  }
  for (let retry = 0; retry <= settings.maxRetries; retry++) {
    const { attempt, delay } = await sendOnce(context, segment, destinations, retry);
    entry.attempt = attempt;
    if (attempt.status === 'generated') {
      await finishDownloads(context, attempt);
      return;
    }
    if (delay === undefined || delay > 60_000 || retry === settings.maxRetries ||
        budgetBlock(settings, ledger, limit, remaining + 1)) return;
    await sleep(delay);
  }
}

export async function runAudio(options, effects = {}) {
  const root = await realpath(options.workspace).catch(() => {
    throw new AudioError('The task workspace must already exist.');
  });
  const execute = async () => {
    const { segments, settings } = await loadPlan(root, options, effects.env ?? process.env);
    const ledger = await loadLedger(root, options.authorizeMaxRequests ?? settings.maxRequests);
    const before = ledger.attempts.length;
    if (options.authorizeMaxRequests !== undefined) {
      if (!validLimit(options.authorizeMaxRequests)) throw new AudioError('Invalid explicitly authorized request limit.');
      ledger.authorizedMaxRequests = Math.max(ledger.authorizedMaxRequests, options.authorizeMaxRequests);
    }
    const limit = options.authorizeMaxRequests ?? Math.min(ledger.authorizedMaxRequests, settings.maxRequests);
    if (!options.dryRun) {
      let changed = false;
      for (const attempt of ledger.attempts) {
        if (attempt.status === 'submitting') {
          attempt.status = 'unknown';
          attempt.error = 'submission_unconfirmed';
          changed = true;
        }
      }
      if (changed) await saveLedger(root, ledger);
    }
    const retrySegments = options.retrySegments ?? [];
    const work = [];
    for (const segment of segments) {
      // Validate destinations before the first submission, including pre-existing path components.
      await workspaceFile(root, segment.output);
      for (const format of ['srt', 'jsonl']) await workspaceFile(root, `audio/subtitles/${segment.id}.${format}`);
      work.push(await selectWork(root, segment, ledger, retrySegments));
    }
    const submissions = work.filter(entry => entry.action === 'submit');
    const planned = submissions.length;
    const estimatedSeconds = submissions.reduce((total, entry) => total + entry.segment.estimatedSeconds, 0);
    const budget = estimatedSeconds / 60 > settings.maxEstimatedMinutes
      ? 'estimated_minutes_exceeded' : budgetBlock(settings, ledger, limit, planned);
    const context = {
      root, settings, ledger, limit, fetch: effects.fetch ?? globalThis.fetch,
      inspect: effects.inspectMedia ?? inspectMp3, sleep: effects.wait ?? wait,
    };
    let blocked = budget;
    if (!options.dryRun) {
      for (const entry of work.filter(item => item.action === 'download')) {
        await finishDownloads(context, entry.attempt);
      }
      if (planned && !settings.apiKey) blocked ??= 'missing_or_invalid_ark_api_key';
      if (!blocked) {
        for (const [index, entry] of submissions.entries()) {
          await submitSegment(context, entry, planned - index - 1);
          if (['ark_http_401', 'ark_http_403'].includes(entry.attempt?.error)) {
            blocked = 'ark_access_denied';
            break;
          }
          if (entry.attempt?.error === 'ark_http_429') {
            blocked = 'ark_rate_limited';
            break;
          }
        }
      }
    }
    return {
      mode: options.dryRun ? 'dry-run' : 'execution',
      model: segments[0].body.model,
      requestLimit: limit,
      attemptsBeforeRun: before,
      attemptsThisRun: ledger.attempts.length - before,
      plannedRequests: planned,
      estimatedMinutes: Number((estimatedSeconds / 60).toFixed(3)),
      worstCaseCost: calculateCost(settings.money, ledger.attempts, options.dryRun ? planned : 0),
      envFile: settings.envFile,
      missingConfiguration: [
        ...(!settings.apiKey ? ['ARK_API_KEY'] : []),
        ...(settings.money?.blocked ? ['cost price, billing step or currency'] : []),
      ],
      blocked,
      segments: work.map(describe),
    };
  };
  return options.dryRun ? execute() : withTaskLock(root, execute);
}

function parseArgs(args) {
  const options = { retrySegments: [] };
  const values = new Map([
    ['--workspace', 'workspace'], ['--manifest', 'manifest'], ['--env-file', 'envFile'],
    ['--authorize-max-requests', 'authorizeMaxRequests'],
  ]);
  for (let index = 0; index < args.length; index++) {
    const flag = args[index];
    if (flag === '--dry-run') options.dryRun = true;
    else if (flag === '--resume') continue;
    else if (values.has(flag) || flag === '--retry-segment') {
      const value = args[++index];
      if (!value || value.startsWith('--')) throw new AudioError(`Missing value for ${flag}.`);
      if (flag === '--retry-segment') options.retrySegments.push(value);
      else options[values.get(flag)] = flag === '--authorize-max-requests' && /^\d+$/u.test(value) ? Number(value) : value;
    } else throw new AudioError('Unknown CLI argument.');
  }
  if (!options.workspace || !options.manifest) throw new AudioError('Both --workspace and --manifest are required.');
  return options;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log('generate-audio.mjs --workspace <dir> --manifest <relative-json> [--env-file <path>] [--dry-run] [--resume] [--retry-segment <id>] [--authorize-max-requests <number>]');
    console.log('Run from the project root for its default .env. See assets/.env.example for the available keys.');
    return;
  }
  const result = await runAudio(parseArgs(args));
  console.log(JSON.stringify(result, null, 2));
  if (result.blocked || result.segments.some(entry => entry.action === 'blocked' ||
      (result.mode === 'execution' && entry.status !== 'downloaded'))) process.exitCode = 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error instanceof AudioError ? error.message : 'Audio runner stopped on a local error. Inspect the task state before resuming.');
    process.exitCode = 1;
  });
}
