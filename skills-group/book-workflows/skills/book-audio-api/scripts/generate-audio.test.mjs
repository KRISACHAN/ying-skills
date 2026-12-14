import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { inspectMp3, ledgerPath, sha256 } from './audio-files.mjs';
import { arkBase } from './audio-manifest.mjs';
import { runAudio } from './generate-audio.mjs';

const exec = promisify(execFile);
const manifestPath = 'audio/manifest.json';
const cli = fileURLToPath(new URL('./generate-audio.mjs', import.meta.url));
const exampleRoot = process.env.AUDIO_TEST_EXAMPLE_WORKSPACE;
const example = JSON.parse(await readFile(new URL('../../book-pipeline/assets/example-aesop.json', import.meta.url)));
const mockKey = ['unusable', 'test', 'value'].join('-');
const env = { ARK_API_KEY: mockKey, BOOK_AUDIO_MAX_RETRIES: '0' };
const mp3Frame = Buffer.alloc(417);
mp3Frame.set([0xff, 0xfb, 0x90, 0x64]);
const mockMp3 = Buffer.concat(Array(40).fill(mp3Frame));

async function setup(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'book-audio-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'audio/text'), { recursive: true });
  let manifest;
  if (exampleRoot) {
    await cp(path.join(exampleRoot, 'audio/text'), path.join(root, 'audio/text'), { recursive: true });
    manifest = JSON.parse(await readFile(path.join(exampleRoot, manifestPath)));
  } else {
    manifest = {
      schemaVersion: 1,
      splitVersion: 'paragraph-v1',
      maxRequests: example.audio.maxRequests,
      maxEstimatedMinutes: example.audio.maxEstimatedMinutes,
      audio: { format: 'mp3', watermark: true, includeSubtitles: true },
      segments: [],
    };
    for (const [index, title] of example.source.titles.entries()) {
      const articleId = String(index + 1).padStart(3, '0');
      for (const language of ['en', 'zh-CN']) {
        const id = `${articleId}.${language}.001`;
        const textPath = `audio/text/${id}.txt`;
        const reading = language === 'en' ? `${title}\n“Ready?” \\ 😀` : `第 ${articleId} 篇\n“准备好了。”`;
        const bytes = Buffer.from(reading + '\n');
        await writeFile(path.join(root, textPath), bytes);
        manifest.segments.push({
          id, articleId, unitIds: [articleId], language, textPath, textSha256: sha256(bytes),
          finalPrompt: language === 'en' ? `Read in clear American English.\n${reading}` : `用温和的普通话朗读。\n${reading}`,
          estimatedSeconds: 15, output: `audio/${language}/${articleId}.mp3`,
        });
      }
    }
  }
  const save = () => writeFile(path.join(root, manifestPath), JSON.stringify(manifest));
  await save();
  const envFile = path.join(root, 'empty.env');
  await writeFile(envFile, '');
  return { root, manifest, save, options: { workspace: root, manifest: manifestPath, envFile } };
}

function mockTransport({ failDownload, postStatus, badResponse, wrongMedia } = {}) {
  const posts = [];
  const downloads = [];
  const fetch = async (url, request) => {
    assert.equal(request.redirect, 'error');
    if (request.method === 'POST') {
      assert.equal(url, arkBase + '/contents/generations');
      const body = JSON.parse(request.body);
      posts.push({ body, authorization: request.headers.authorization });
      const serial = posts.length;
      if (postStatus) {
        const result = postStatus(serial);
        if (result === 'timeout') throw new Error('mock signed-url and secret must not leak');
        if (result) return new Response(null, { status: result, headers: { 'retry-after': '0' } });
      }
      if (badResponse) return Response.json(badResponse);
      const base = `https://mock-storage.test/${serial}`;
      return Response.json({
        id: `cg-test-${serial}`,
        model: body.model,
        output_format: 'mp3',
        content: {
          audios: [{ url: `${base}.mp3?private-sign=secret` }],
          ...(body.include && {
            subtitles: ['srt', 'jsonl'].map(format => ({ format, url: `${base}.${format}?private-sign=secret` })),
          }),
        },
        usage: { duration_ms: 1080, final_duration_ms: 1042 },
      });
    }
    assert.equal(request.method, 'GET');
    assert.equal(request.headers, undefined);
    const pathname = new URL(url).pathname;
    downloads.push(pathname);
    const error = failDownload?.(pathname);
    if (error === 'disconnect') throw new Error('mock connection interrupted');
    if (error) return new Response(null, { status: error });
    if (pathname.endsWith('.mp3')) {
      return wrongMedia
        ? new Response('<html>error</html>', { headers: { 'content-type': 'text/html' } })
        : new Response(mockMp3, { headers: { 'content-type': 'audio/mpeg' } });
    }
    return pathname.endsWith('.srt')
      ? new Response('1\n00:00:00,000 --> 00:00:01,000\nMock subtitle.\n', { headers: { 'content-type': 'text/plain' } })
      : new Response('{"text":"Mock subtitle."}\n', { headers: { 'content-type': 'application/jsonl' } });
  };
  return { fetch, posts, downloads };
}

function effects(mock, config = env) {
  return {
    env: config, fetch: mock.fetch, wait: async () => {},
    inspectMedia: process.env.AUDIO_TEST_REAL_DECODER === '1'
      ? inspectMp3 : async () => 'decoder_unavailable',
  };
}

const unreachable = async () => assert.fail('unexpected HTTP request');

test('three Aesop fables plan six bilingual segments without credentials or network', async t => {
  const { root, options, manifest } = await setup(t);
  const plan = await runAudio({ ...options, dryRun: true }, { env: {}, fetch: unreachable });
  assert.equal(plan.plannedRequests, 6);
  assert.equal(plan.attemptsThisRun, 0);
  assert.deepEqual(plan.segments.map(({ id }) => id), manifest.segments.map(({ id }) => id));
  assert.deepEqual(plan.missingConfiguration, ['ARK_API_KEY']);
  assert.equal(plan.blocked, null);
  await assert.rejects(readFile(path.join(root, ledgerPath)), { code: 'ENOENT' });

  const result = await exec(process.execPath, [cli, '--workspace', root, '--manifest', manifestPath, '--dry-run'],
    { cwd: root, env: {} });
  assert.equal(JSON.parse(result.stdout).plannedRequests, 6);
});

test('Ark rejects unresolved, agent-only and mixed plans before accessing credentials or submitting', async t => {
  const { root, options, manifest, save } = await setup(t);
  const mock = mockTransport();
  const invalidEnv = { ...options, envFile: path.join(root, 'not-present.env') };
  assert.equal(example.audio.provider, 'auto');
  for (const provider of [example.audio.provider, 'agent', 'seko']) {
    manifest.audio.provider = provider;
    await save();
    await assert.rejects(runAudio(invalidEnv, effects(mock)), /seed-audio manifest/u);
  }
  manifest.audio.provider = 'seed-audio';
  manifest.segments.at(-1).provider = 'agent';
  await save();
  await assert.rejects(runAudio(options, effects(mock)), /seed-audio manifest/u);
  assert.equal(mock.posts.length, 0);
  await assert.rejects(readFile(path.join(root, ledgerPath)), { code: 'ENOENT' });
});

test('an explicit Ark fallback submits only the selected language and resumes without duplicates', async t => {
  const { options, manifest, save } = await setup(t);
  const mock = mockTransport();
  manifest.audio.provider = 'seed-audio';
  manifest.segments = manifest.segments.filter(segment => segment.language === 'en');
  manifest.maxRequests = 3;
  await save();
  const result = await runAudio(options, effects(mock));
  assert.equal(result.attemptsThisRun, 3);
  assert.deepEqual(mock.posts.map(post => post.body.content.at(-1).text),
    manifest.segments.map(segment => segment.finalPrompt));
  const resumed = await runAudio(options, effects(mock));
  assert.equal(resumed.attemptsThisRun, 0);
  assert.equal(mock.posts.length, 3);
});

test('CLI selects the project dotenv by default and never falls back to the task dotenv', async t => {
  const { root } = await setup(t);
  const project = path.join(await realpath(root), 'project');
  const task = path.join(project, 'task');
  await mkdir(task, { recursive: true });
  await cp(path.join(root, 'audio'), path.join(task, 'audio'), { recursive: true });
  await writeFile(path.join(task, '.env'), `ARK_API_KEY=${mockKey}\n`);
  const plan = async (...args) => {
    const { stdout } = await exec(process.execPath,
      [cli, '--workspace', 'task', '--manifest', manifestPath, '--dry-run', ...args],
      { cwd: project, env: {} });
    return JSON.parse(stdout);
  };
  const projectEnv = path.join(project, '.env');
  const missing = await plan();
  assert.deepEqual(missing.envFile, { path: projectEnv, exists: false });
  assert.deepEqual(missing.missingConfiguration, ['ARK_API_KEY']);
  assert.equal(missing.plannedRequests, 6);

  await writeFile(projectEnv, `ARK_API_KEY=${mockKey}\n`);
  const configured = await plan();
  assert.deepEqual(configured.envFile, { path: projectEnv, exists: true });
  assert.deepEqual(configured.missingConfiguration, []);
  assert.doesNotMatch(JSON.stringify(configured), /unusable-test-value/u);

  const override = path.join(project, 'override.env');
  await writeFile(override, '');
  const explicit = await plan('--env-file', 'override.env');
  assert.deepEqual(explicit.envFile, { path: override, exists: true });
  assert.deepEqual(explicit.missingConfiguration, ['ARK_API_KEY']);
});

test('official-shaped mock preserves all six prompts, downloads six MP3s and subtitles, then makes zero requests on rerun', async t => {
  const { root, options, manifest, save } = await setup(t);
  manifest.audio.watermark = false;
  await save();
  const mock = mockTransport();
  const result = await runAudio(options, effects(mock));
  assert.equal(result.attemptsThisRun, 6);
  assert.equal(mock.posts.length, 6);
  assert.equal(mock.downloads.length, 18);
  for (const [index, entry] of result.segments.entries()) {
    assert.equal(entry.status, 'downloaded');
    assert.equal(entry.contentReview, 'pending');
    assert.equal(entry.billableDurationMs, 1080);
    assert.equal(entry.finalDurationMs, 1042);
    assert.equal(entry.artifacts.length, 3);
    assert.equal(entry.artifacts[0].media, process.env.AUDIO_TEST_REAL_DECODER === '1' ? 'decoded' : 'decoder_unavailable');
    assert.deepEqual(await readFile(path.join(root, entry.output)), mockMp3);
    assert.deepEqual(mock.posts[index], {
      authorization: `Bearer ${mockKey}`,
      body: {
        model: 'doubao-seed-audio-1-5-261128',
        content: [{ type: 'text', text: manifest.segments[index].finalPrompt }],
        output_format: 'mp3',
        audio_config: { sample_rate: 44100, speech_rate: 0, loudness_rate: 0, pitch_rate: 0 },
        watermark: false,
        include: ['subtitles.srt', 'subtitles.jsonl'],
      },
    });
  }
  const ledger = await readFile(path.join(root, ledgerPath), 'utf8');
  assert.doesNotMatch(ledger + JSON.stringify(result), /private-sign|unusable-test-value/u);
  const resumed = await runAudio(options, { env: {}, fetch: unreachable });
  assert.equal(resumed.attemptsBeforeRun, 6);
  assert.equal(resumed.attemptsThisRun, 0);
  assert.ok(resumed.segments.every(entry => entry.action === 'cached'));
});

test('download interruption resumes only the missing artifact, within the original six attempts', async t => {
  const { root, options } = await setup(t);
  let interrupt = true;
  const mock = mockTransport({ failDownload: name => interrupt && name === '/2.mp3' ? 'disconnect' : null });
  const first = await runAudio(options, effects(mock));
  assert.equal(first.attemptsThisRun, 6);
  assert.equal(first.segments[1].artifacts[0].error, 'download_interrupted');
  const before = mock.downloads.length;
  assert.match(await readFile(path.join(root, ledgerPath), 'utf8'), /private-sign/u);
  assert.doesNotMatch(JSON.stringify(first), /private-sign/u);
  interrupt = false;
  const resumed = await runAudio(options, effects(mock, {}));
  assert.equal(resumed.attemptsThisRun, 0);
  assert.deepEqual(mock.downloads.slice(before), ['/2.mp3']);
  assert.ok(resumed.segments.every(entry => entry.status === 'downloaded'));
  assert.doesNotMatch(await readFile(path.join(root, ledgerPath), 'utf8'), /private-sign/u);
});

test('timeout, server errors, and malformed successful responses stay unknown until individually authorized', async t => {
  for (const scenario of [
    { postStatus: () => 'timeout', expected: 'submission_unconfirmed' },
    { postStatus: () => 503, expected: 'ark_http_503' },
    { badResponse: { content: { audios: [] } }, expected: 'invalid_generation_response' },
    { badResponse: { error: { message: 'private-sign' } }, expected: 'invalid_generation_response' },
  ]) {
    const { options, manifest, save } = await setup(t);
    manifest.segments = manifest.segments.slice(0, 1);
    await save();
    const mock = mockTransport(scenario);
    const first = await runAudio(options, effects(mock));
    assert.equal(first.segments[0].status, 'unknown');
    assert.equal(first.segments[0].error, scenario.expected);
    assert.equal(first.attemptsThisRun, 1);
    const resume = await runAudio(options, { env, fetch: unreachable });
    assert.equal(resume.segments[0].action, 'blocked');
    assert.equal(resume.attemptsThisRun, 0);
    const authorized = await runAudio({ ...options, retrySegments: [manifest.segments[0].id] }, effects(mockTransport()));
    assert.equal(authorized.attemptsThisRun, 1);
    assert.equal(authorized.segments[0].status, 'downloaded');
  }
});

test('a persisted in-flight attempt is recovered as unknown; an active lock rejects a second writer', async t => {
  const { root, manifest, options, save } = await setup(t);
  manifest.segments = manifest.segments.slice(0, 1);
  await save();
  let announcePost;
  const reachedPost = new Promise(resolve => { announcePost = resolve; });
  let finishPost;
  const gate = new Promise(resolve => { finishPost = resolve; });
  const running = runAudio(options, {
    env, fetch: async () => { announcePost(); await gate; throw new Error('disconnect'); },
  });
  await reachedPost;
  try {
    await assert.rejects(runAudio(options, { env, fetch: unreachable }), /is locked/u);
    const snapshot = await readFile(path.join(root, ledgerPath));
    finishPost();
    await running;
    await writeFile(path.join(root, ledgerPath), snapshot);
  } finally {
    finishPost();
    await running;
  }
  const afterCrash = await runAudio(options, { env, fetch: unreachable });
  assert.equal(afterCrash.attemptsBeforeRun, 1);
  assert.equal(afterCrash.attemptsThisRun, 0);
  assert.equal(afterCrash.segments[0].status, 'unknown');
  assert.equal(JSON.parse(await readFile(path.join(root, ledgerPath))).attempts[0].status, 'unknown');
});

test('a Chinese prompt edit cannot reset the ledger and only regenerates the explicitly budgeted segment', async t => {
  const { root, options, manifest, save } = await setup(t);
  const mock = mockTransport();
  await runAudio(options, effects(mock));
  const chinese = manifest.segments.find(segment => segment.language === 'zh-CN');
  chinese.finalPrompt += '\n放慢一点。';
  manifest.maxRequests = 20;
  await save();
  const blocked = await runAudio(options, { env, fetch: unreachable });
  assert.equal(blocked.requestLimit, 6);
  assert.equal(blocked.blocked, 'request_budget_exhausted');
  assert.equal(blocked.plannedRequests, 1);
  const resumed = await runAudio({ ...options, authorizeMaxRequests: 7 }, effects(mock));
  assert.equal(resumed.attemptsThisRun, 1);
  assert.equal(resumed.segments.filter(entry => entry.action === 'cached').length, 5);
  const replacement = resumed.segments.find(entry => entry.id === chinese.id);
  assert.notEqual(replacement.artifacts[0].path, chinese.output);
  assert.deepEqual(await readFile(path.join(root, chinese.output)), mockMp3);
  assert.equal(mock.posts.at(-1).body.content[0].text, chinese.finalPrompt);
});

test('known rejections and retries consume attempts, auth errors stop later submissions', async t => {
  const { options, manifest, save } = await setup(t);
  const unauthenticated = mockTransport({ postStatus: () => 401 });
  const first = await runAudio(options, effects(unauthenticated));
  assert.equal(first.attemptsThisRun, 1);
  assert.equal(first.blocked, 'ark_access_denied');

  manifest.segments = manifest.segments.slice(1, 2);
  await save();
  const limited = mockTransport({ postStatus: index => index === 1 ? 429 : null });
  const retry = await runAudio(options, effects(limited, { ...env, BOOK_AUDIO_MAX_RETRIES: '1' }));
  assert.equal(retry.attemptsBeforeRun, 1);
  assert.equal(retry.attemptsThisRun, 2);
  assert.equal(retry.segments[0].status, 'downloaded');
});

test('expired artifact URLs and wrong media do not cause automatic resubmission', async t => {
  for (const configuration of [{ failDownload: name => name.endsWith('.mp3') ? 403 : null }, { wrongMedia: true }]) {
    const { options, manifest, save } = await setup(t);
    manifest.segments = manifest.segments.slice(0, 1);
    await save();
    const mock = mockTransport(configuration);
    const first = await runAudio(options, effects(mock));
    assert.equal(first.segments[0].status, 'generated');
    assert.ok(['download_unavailable', 'wrong_media_type'].includes(first.segments[0].artifacts[0].error));
    const resumed = await runAudio(options, effects(mock));
    assert.equal(resumed.attemptsThisRun, 0);
    assert.equal(mock.posts.length, 1);
    const replaced = await runAudio(
      { ...options, retrySegments: [manifest.segments[0].id] },
      effects(mockTransport()),
    );
    assert.equal(replaced.attemptsThisRun, 1);
    assert.equal(replaced.segments[0].status, 'downloaded');
  }
});

test('dotenv handles multiline values and process environment values win with no secret in summaries', async t => {
  const { root, options, manifest, save } = await setup(t);
  manifest.segments = manifest.segments.slice(0, 1);
  await save();
  const dotenv = path.join(root, 'settings.env');
  await writeFile(dotenv, 'ARK_API_KEY="unused fake key"\nBOOK_AUDIO_SAMPLE_RATE=24000\nUNRELATED="first\nsecond"\n');
  const mock = mockTransport();
  const result = await runAudio({ ...options, envFile: dotenv }, effects(mock));
  assert.equal(mock.posts[0].authorization, `Bearer ${mockKey}`);
  assert.equal(mock.posts[0].body.audio_config.sample_rate, 24000);
  assert.doesNotMatch(JSON.stringify(result), /fake key|unusable-test-value/u);
});

test('missing credentials, excessive cost, prompt overflow and unsafe paths block before POST', async t => {
  const { root, options, manifest, save } = await setup(t);
  const noKey = await runAudio(options, { env: {}, fetch: unreachable });
  assert.equal(noKey.blocked, 'missing_or_invalid_ark_api_key');
  const hardCap = await runAudio({ ...options, dryRun: true }, {
    env: { ...env, BOOK_AUDIO_MAX_COST: '1', BOOK_AUDIO_PRICE_PER_MINUTE: '0.1',
      BOOK_AUDIO_CURRENCY: 'CNY', BOOK_AUDIO_BILLING_STEP_SECONDS: '1' },
    fetch: unreachable,
  });
  assert.equal(hardCap.blocked, 'cost_budget_exhausted');
  assert.equal(hardCap.worstCaseCost.amount, 3.6);
  const segment = manifest.segments[0];
  const prompt = segment.finalPrompt;
  segment.finalPrompt += '太'.repeat(10_000);
  await save();
  await assert.rejects(runAudio(options, { env, fetch: unreachable }), /10,000/u);
  segment.finalPrompt = prompt;
  await save();
  await symlink(root, path.join(root, 'audio/en'));
  await assert.rejects(runAudio(options, { env, fetch: unreachable }), /ordinary workspace/u);
  await assert.rejects(runAudio({ ...options, manifest: '../manifest.json' }, { env, fetch: unreachable }), /relative/u);
});
