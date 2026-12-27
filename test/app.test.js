import assert from 'node:assert/strict';
import test from 'node:test';

import { createDemoServer, readPort, readReleaseVersion } from '../src/app.js';

async function request(server, path) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`);
    return {
      status: response.status,
      contentType: response.headers.get('content-type'),
      body: await response.text(),
    };
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

test('GET / renders the VibeHosting closed beta invitation', async () => {
  const response = await request(createDemoServer({ RELEASE_VERSION: 'workshop-2026.10.10' }), '/');

  assert.equal(response.status, 200);
  assert.match(response.contentType, /^text\/html; charset=utf-8$/);
  assert.match(response.body, /ВайбХостинг/);
  assert.match(response.body, /Написал\. Подтвердил\. Опубликовал\./);
  assert.match(response.body, /Стать бета-тестировщиком/);
  assert.match(response.body, /Закрытая бета/);
  assert.match(response.body, /до 3 участников/);
  assert.match(response.body, /7 дней бесплатно/);
  assert.ok(response.body.includes('property="og:image" content="https://xn--80acbgye4ag1ak4a.xn--p1ai/assets/closed-beta.png"'));
  assert.match(response.body, /подключаете MCP/i);
  assert.match(response.body, /план/i);
  assert.match(response.body, /публичный адрес/i);
  assert.doesNotMatch(response.body, /workshop-2026\.10\.10/);
});

test('landing describes the bounded v1 contract without invented proof', async () => {
  const response = await request(createDemoServer({}), '/');

  assert.match(response.body, /stateless HTTP/i);
  assert.match(response.body, /Dockerfile/i);
  assert.match(response.body, /health check/i);
  assert.match(response.body, /откат/i);
  assert.match(response.body, /Автооткат временно недоступен/);
  assert.match(response.body, /готовый публичный образ в GHCR/i);
  assert.match(response.body, /одноразовое приглашение/i);
  assert.match(response.body, /href="\/downloads\/vibehosting-mcp\.mjs"/);
  assert.doesNotMatch(response.body, /Собрать точную Git-ревизию/);
  assert.doesNotMatch(response.body, /тысяч[аи] (?:клиентов|пользователей)/i);
  assert.doesNotMatch(response.body, /отзыв/i);
});

test('landing keeps a usable document outline and accessibility affordances', async () => {
  const response = await request(createDemoServer({}), '/');

  assert.match(response.body, /<html lang="ru">/);
  assert.match(response.body, /<main/);
  assert.match(response.body, /<h1/);
  assert.match(response.body, /href="#early-access"/);
  assert.match(response.body, /prefers-reduced-motion/);
  assert.match(response.body, /:focus-visible/);
});

test('EA-001/006: early access ends in a labelled contact form, not another top anchor',async()=>{
  const {body}=await request(createDemoServer({}),'/');
  assert.match(body,/<form[^>]+id="early-access-form"/);
  assert.match(body,/name="name"[^>]+required/);assert.match(body,/type="email"[^>]+required/);
  assert.match(body,/type="submit"[^>]*>Отправить заявку/);
  assert.match(body,/role="status"/);assert.doesNotMatch(body,/Я хочу попробовать ↑/);
});

test('GET /health returns a small healthy JSON response', async () => {
  const response = await request(createDemoServer({}), '/health');

  assert.equal(response.status, 200);
  assert.match(response.contentType, /^application\/json; charset=utf-8$/);
  assert.deepEqual(JSON.parse(response.body), { status: 'ok' });
});

test('landing display font is served from the application itself', async () => {
  const response = await request(createDemoServer({}), '/assets/unbounded.ttf');

  assert.equal(response.status, 200);
  assert.equal(response.contentType, 'font/ttf');
  assert.ok(response.body.length > 1000);
});

test('public MCP bridge download is self-contained code without local operator paths or embedded credentials', async () => {
  const response = await request(createDemoServer({}), '/downloads/vibehosting-mcp.mjs');
  assert.equal(response.status, 200);
  assert.equal(response.contentType, 'application/javascript; charset=utf-8');
  assert.match(response.body, /createLocalMcpBridge/);
  assert.match(response.body, /Model Context Protocol/);
  assert.doesNotMatch(response.body, /\/Users\/|Bearer vh_[A-Za-z0-9_-]{43}|vh_[A-Za-z0-9_-]{43}|railway-alt|generic_docker_deployer/);
  assert.ok(response.body.length > 1000);
});

test('unknown paths return JSON 404 without exposing internals', async () => {
  const response = await request(createDemoServer({}), '/missing');

  assert.equal(response.status, 404);
  assert.deepEqual(JSON.parse(response.body), { error: 'not_found' });
});

test('release version accepts a bounded public identifier and rejects unsafe input', () => {
  assert.equal(readReleaseVersion({ RELEASE_VERSION: 'release-1.2.3_rc1' }), 'release-1.2.3_rc1');
  assert.equal(readReleaseVersion({ RELEASE_VERSION: '<script>alert(1)</script>' }), 'local');
  assert.equal(readReleaseVersion({ RELEASE_VERSION: 'x'.repeat(65) }), 'local');
  assert.equal(readReleaseVersion({}), 'local');
});

test('port defaults to 8080 and accepts only an unprivileged TCP port', () => {
  assert.equal(readPort({}), 8080);
  assert.equal(readPort({ PORT: '9090' }), 9090);
  assert.throws(() => readPort({ PORT: '80' }), /PORT/);
  assert.throws(() => readPort({ PORT: 'not-a-port' }), /PORT/);
});
