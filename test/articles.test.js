import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { createDemoServer } from '../src/app.js';
import { loadArticles, renderMarkdown } from '../src/articles.js';

test('only article detail pages include the consent loader', async () => {
  for (const path of ['/', '/articles', '/missing']) {
    assert.doesNotMatch((await request(createDemoServer(), path)).body, /opt-in\.js|G-FND7L1RSN3|115145045/);
  }
  const article = await request(createDemoServer(), '/articles/docker-obraz-i-digest');
  assert.equal(article.body.match(/opt-in\.js/g)?.length, 1);
  assert.match(article.body, /data-ga="G-FND7L1RSN3" data-ym="115145045"/);
  for (const ext of ['css', 'js']) {
    assert.equal((await request(createDemoServer(), '/assets/opt-in.' + ext)).status, 200);
  }
});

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

test('GET / renders the Articles section and links to individual articles', async () => {
  const response = await request(createDemoServer({}), '/');
  assert.equal(response.status, 200);
  assert.match(response.body, /id="articles"/);
  assert.match(response.body, /Статьи и заметки/);
  assert.match(response.body, /href="\/articles\/[a-z0-9-]+"/);
});

test('all ten new articles are available through the public article surface', async () => {
  const slugs = ['kak-razmestit-prilozhenie-posle-ai','kak-razmestit-sait-v-internete','kak-vybrat-hosting','kak-razvernut-prilozhenie','chto-takoe-docker-konteiner','docker-obraz-i-digest','chto-takoe-health-check','sait-rabotaet-prilozhenie-net','kak-poruchit-deploy-ai-agentu','chto-proverit-posle-publikacii'];
  const index = await request(createDemoServer({}), '/articles');
  for (const slug of slugs) {
    assert.ok(index.body.includes(`/articles/${slug}`));
    const article = await request(createDemoServer({}), `/articles/${slug}`);
    assert.equal(article.status, 200, slug);
    assert.match(article.body, /<h1>/);
  }
});

test('December articles are listed and publicly readable', async () => {
  const slugs = ['podgotovka-k-pervomu-deploy','port-i-publichny-address','peremennye-okruzheniya-i-sekrety','dannye-konteinera-i-postoyannoe-hranilishche','kak-vybrat-health-endpoint','proverka-pered-obnovleniem-prilozheniya','chto-oznachaet-otkat-prilozheniya','logi-prilozheniya-posle-neudachnogo-zapuska','limity-pamyati-i-cpu-konteinera','kak-bezopasno-peredat-obraz-v-reestr'];
  const index = await request(createDemoServer({}), '/articles');
  const sitemap = await request(createDemoServer({}), '/sitemap.xml');
  for (const slug of slugs) {
    assert.ok(index.body.includes(`/articles/${slug}`), slug);
    assert.ok(sitemap.body.includes(`/articles/${slug}`), slug);
    const article = await request(createDemoServer({}), `/articles/${slug}`);
    assert.equal(article.status, 200, slug);
    assert.match(article.body, /<h1>/);
  }
});

test('GET /articles and GET /articles/:slug render article list and full article HTML', async () => {
  const indexRes = await request(createDemoServer({}), '/articles');
  assert.equal(indexRes.status, 200);
  assert.match(indexRes.body, /Статьи и заметки/);
  assert.match(indexRes.body, /mcp-deploy-how-it-works/);

  const articleRes = await request(createDemoServer({}), '/articles/mcp-deploy-how-it-works');
  assert.equal(articleRes.status, 200);
  assert.match(articleRes.body, /Как работает публикация через MCP/);
  assert.match(articleRes.body, /<h1>Как работает публикация через MCP/);

  const missingRes = await request(createDemoServer({}), '/articles/does-not-exist');
  assert.equal(missingRes.status, 404);

  const traversalRes = await request(createDemoServer({}), '/articles/..%2Fpackage.json');
  assert.equal(traversalRes.status, 404);
});

test('robots and sitemap expose exactly the canonical article URLs', async () => {
  const robots = await request(createDemoServer({}), '/robots.txt');
  assert.equal(robots.status, 200);
  assert.match(robots.contentType, /^text\/plain/);
  assert.match(robots.body, /Sitemap: https:\/\/xn--80acbgye4ag1ak4a\.xn--p1ai\/sitemap\.xml/);
  const map = await request(createDemoServer({}), '/sitemap.xml');
  assert.equal(map.status, 200);
  assert.match(map.contentType, /^application\/xml/);
  assert.match(map.body, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  for (const article of loadArticles()) assert.ok(map.body.includes(`<loc>https://xn--80acbgye4ag1ak4a.xn--p1ai/articles/${article.slug}</loc>`));
  assert.equal((map.body.match(/<url>/g) ?? []).length, loadArticles().length + 2);
  assert.doesNotMatch(map.body, /sslip\.io|\/health/);
});

test('loadArticles sorts newest-first and escapes HTML/XSS in Markdown', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vh-articles-'));
  try {
    writeFileSync(join(dir, 'older-post.md'), '---\ntitle: Older\ndate: 2026-10-01\nsummary: First\ntag: Тест\n---\n\nHello **world** and <script>alert(1)</script> [bad](javascript:alert(1))');
    writeFileSync(join(dir, 'newer-post.md'), '---\ntitle: Newer\ndate: 2026-11-29\nsummary: Second\n---\n\n## Heading\n\n- item 1\n- item 2');

    const articles = loadArticles(dir);
    assert.equal(articles.length, 2);
    assert.equal(articles[0].slug, 'newer-post');
    assert.equal(articles[1].slug, 'older-post');
    assert.doesNotMatch(articles[1].bodyHtml, /<script>/);
    assert.match(articles[1].bodyHtml, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(articles[1].bodyHtml, /javascript:/);
    assert.match(renderMarkdown('> quote'), /<blockquote><p>quote<\/p><\/blockquote>/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Image diagnosis links lead to the release, rollback and network checks', async () => {
  const links = {
    'docker-obraz-i-digest': ['chto-oznachaet-otkat-prilozheniya', 'chto-proverit-posle-publikacii'],
    'chto-proverit-posle-publikacii': ['docker-obraz-i-digest', 'adres-proslushivaniya-v-konteynere'],
    'adres-proslushivaniya-v-konteynere': ['docker-obraz-i-digest'],
  };
  for (const [slug, targets] of Object.entries(links)) {
    const { body } = await request(createDemoServer(), '/articles/' + slug);
    const prose = body.split('class="prose"')[1]?.split('</article>')[0] ?? '';
    for (const target of targets) {
      assert.ok(prose.includes('href="/articles/' + target + '"'), slug + ' → ' + target);
      assert.equal((await request(createDemoServer(), '/articles/' + target)).status, 200);
    }
  }
});
