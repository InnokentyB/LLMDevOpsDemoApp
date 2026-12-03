import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parseMcpHttpBody, runAutoDeploy, validateConfig } from '../scripts/mcp-autodeploy.mjs';

const BASE_ENV = {
  VIBEHOSTING_MCP_TOKEN: 'secret-token-value-12345',
  IMAGE_REPO: 'ghcr.io/innokentyb/llmdevops-demo-app',
  IMAGE_DIGEST: 'sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  SOURCE_COMMIT: '0123456789abcdef0123456789abcdef01234567',
  GITHUB_REPOSITORY_URL: 'https://github.com/InnokentyB/LLMDevOpsDemoApp',
  GIT_REF: 'main',
  IDEMPOTENCY_KEY: 'gha-42-1',
};

function makeResponse({ status = 200, body = '', contentType = 'application/json', sessionId = 'sess-1' }) {
  const headers = new Map([['content-type', contentType]]);
  if (sessionId) {
    headers.set('mcp-session-id', sessionId);
  }
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return headers.get(name.toLowerCase()) ?? null;
      },
    },
    async text() {
      return body;
    },
  };
}

test('validateConfig rejects non-digest image references and non-https endpoints', () => {
  assert.throws(
    () => validateConfig({ ...BASE_ENV, IMAGE_DIGEST: 'latest' }),
    /Invalid IMAGE_DIGEST/,
  );
  assert.throws(
    () => validateConfig({ ...BASE_ENV, VIBEHOSTING_MCP_ENDPOINT: 'http://mcp.example.com/mcp' }),
    /must use https:\/\//,
  );
  assert.throws(
    () => validateConfig({ ...BASE_ENV, SOURCE_COMMIT: 'shortsha' }),
    /Invalid SOURCE_COMMIT/,
  );
});

test('parseMcpHttpBody parses both SSE and plain JSON responses', () => {
  const sse = 'event: message\ndata: {"jsonrpc":"2.0","id":2,"result":{"ok":true}}\n\n';
  assert.deepEqual(parseMcpHttpBody(sse, 'text/event-stream'), {
    jsonrpc: '2.0',
    id: 2,
    result: { ok: true },
  });

  const json = '{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2024-11-05"}}';
  assert.deepEqual(parseMcpHttpBody(json, 'application/json'), {
    jsonrpc: '2.0',
    id: 1,
    result: { protocolVersion: '2024-11-05' },
  });
});

test('runAutoDeploy executes initialize -> plan_deployment -> deploy_project over SSE', async () => {
  const calls = [];
  const logs = [];

  const mockFetch = async (url, init) => {
    const parsed = JSON.parse(init.body);
    calls.push({ url, headers: init.headers, body: parsed });

    if (parsed.method === 'initialize') {
      return makeResponse({
        contentType: 'text/event-stream',
        body: 'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2024-11-05"}}\n\n',
      });
    }
    if (parsed.method === 'notifications/initialized') {
      return makeResponse({ status: 202, body: '' });
    }
    if (parsed.method === 'tools/call' && parsed.params.name === 'plan_deployment') {
      return makeResponse({
        contentType: 'text/event-stream',
        body: `event: message\ndata: ${JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          result: {
            structuredContent: {
              id: 'plan_123',
              confirmation: 'DEPLOY plan_123',
            },
          },
        })}\n\n`,
      });
    }
    if (parsed.method === 'tools/call' && parsed.params.name === 'deploy_project') {
      return makeResponse({
        contentType: 'application/json',
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 3,
          result: {
            structuredContent: {
              operationId: 'op_999',
              releaseId: 'rel_777',
              status: 'ready_for_owner_review',
              evidence: { publicHealth: 'healthy' },
            },
          },
        }),
      });
    }
    throw new Error(`Unexpected RPC call: ${parsed.method}`);
  };

  const summary = await runAutoDeploy(BASE_ENV, {
    fetchImpl: mockFetch,
    logger: { log: (msg) => logs.push(msg) },
  });

  assert.equal(summary.operationId, 'op_999');
  assert.equal(summary.releaseId, 'rel_777');
  assert.equal(summary.status, 'ready_for_owner_review');
  assert.equal(summary.publicHealth, 'healthy');
  assert.equal(calls.length, 4);
  assert.equal(calls[2].headers['mcp-session-id'], 'sess-1');
  assert.equal(
    calls[2].body.params.arguments.image,
    `${BASE_ENV.IMAGE_REPO}@${BASE_ENV.IMAGE_DIGEST}`,
  );
  assert.equal(calls[3].body.params.arguments.idempotencyKey, 'gha-42-1');
  assert.equal(logs.length, 1);
  assert.doesNotMatch(logs[0], new RegExp(BASE_ENV.VIBEHOSTING_MCP_TOKEN));
});

test('runAutoDeploy fails on unhealthy deployment and never leaks the bearer token', async () => {
  const mockFetch = async (_url, init) => {
    const parsed = JSON.parse(init.body);
    if (parsed.method === 'initialize') {
      return makeResponse({
        status: 401,
        body: `Unauthorized token ${BASE_ENV.VIBEHOSTING_MCP_TOKEN}`,
      });
    }
    throw new Error('Should not reach further steps');
  };

  await assert.rejects(
    () => runAutoDeploy(BASE_ENV, { fetchImpl: mockFetch, logger: { log() {} } }),
    (err) => {
      assert.match(err.message, /MCP HTTP 401/);
      assert.match(err.message, /\[REDACTED\]/);
      assert.doesNotMatch(err.message, new RegExp(BASE_ENV.VIBEHOSTING_MCP_TOKEN));
      return true;
    },
  );
});

test('publish-image workflow wires conditional MCP auto-deploy without breaking builds without the secret', async () => {
  const workflow = await readFile(new URL('../.github/workflows/publish-image.yml', import.meta.url), 'utf8');

  assert.match(workflow, /id:\s*build/);
  assert.match(workflow, /VIBEHOSTING_MCP_TOKEN:\s*\$\{\{\s*secrets\.VIBEHOSTING_MCP_TOKEN\s*\}\}/);
  assert.match(workflow, /IMAGE_DIGEST:\s*\$\{\{\s*steps\.build\.outputs\.digest\s*\}\}/);
  assert.match(workflow, /node scripts\/mcp-autodeploy\.mjs/);
  assert.match(workflow, /Skipping auto-deploy/);
});
