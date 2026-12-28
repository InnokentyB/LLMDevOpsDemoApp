import http from 'node:http';
import {PRODUCT_PATHS, PRODUCT_ALIASES, renderProductPage} from './product-pages.js';
import { readFileSync } from 'node:fs';
import { FAVICON_LINK, BRAND_STYLES, brandLink } from './branding.js';
import {
  loadArticles,
  renderArticlePage,
  renderArticlesIndexPage,
  renderArticlesSection,
} from './articles.js';

const DEFAULT_PORT = 8080;
const CANONICAL_SITE = 'https://xn--80acbgye4ag1ak4a.xn--p1ai';
const DEFAULT_RELEASE_VERSION = 'local';
const SAFE_RELEASE_VERSION = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const DISPLAY_FONT = readFileSync(new URL('../assets/Unbounded-Variable.ttf', import.meta.url));
const LAUNCH = readFileSync(new URL('../assets/launch.webp', import.meta.url));
const PREVIEW = readFileSync(new URL('../assets/closed-beta.png', import.meta.url));
const LOGO = readFileSync(new URL('../assets/vibehosting-logo.png', import.meta.url));
const MCP_BRIDGE = readFileSync(new URL('../assets/downloads/vibehosting-mcp.mjs', import.meta.url));
const EARLY_ACCESS_CLIENT=readFileSync(new URL('./early-access-client.js',import.meta.url));
const optInAssets = new Map([
  ['/assets/opt-in.js', ['application/javascript', readFileSync(new URL('../assets/opt-in.js', import.meta.url))]],
  ['/assets/opt-in.css', ['text/css', readFileSync(new URL('../assets/opt-in.css', import.meta.url))]],
]);

export function readReleaseVersion(env = process.env) {
  const candidate = env.RELEASE_VERSION?.trim();
  return candidate && SAFE_RELEASE_VERSION.test(candidate) ? candidate : DEFAULT_RELEASE_VERSION;
}

export function readPort(env = process.env) {
  const candidate = env.PORT ?? String(DEFAULT_PORT);
  if (!/^\d+$/.test(candidate)) {
    throw new Error('PORT must be an integer between 1024 and 65535.');
  }

  const port = Number(candidate);
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) {
    throw new Error('PORT must be an integer between 1024 and 65535.');
  }
  return port;
}

export function createDemoServer(env = process.env, options = {}) {
  const articles = loadArticles(options.articlesDir);
  const articlesBySlug = new Map(articles.map((article) => [article.slug, article]));

  return http.createServer((request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;

    if (['GET', 'HEAD'].includes(request.method) && optInAssets.has(pathname)) {
      const [type, body] = optInAssets.get(pathname);
      send(response, 200, type + '; charset=utf-8', body);
      return;
    }
    if (request.method === 'GET' && pathname === '/robots.txt') {
      send(response, 200, 'text/plain; charset=utf-8', `User-agent: *\nAllow: /\nSitemap: ${CANONICAL_SITE}/sitemap.xml\n`);
      return;
    }
    if (request.method === 'GET' && pathname === '/sitemap.xml') {
      const urls = ['/', '/articles', ...PRODUCT_PATHS, ...articles.map(article => `/articles/${article.slug}`)];
      const entries = urls.map(path => `<url><loc>${CANONICAL_SITE}${path}</loc></url>`).join('');
      send(response, 200, 'application/xml; charset=utf-8', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</urlset>\n`);
      return;
    }

    if (['GET', 'HEAD'].includes(request.method) &&
        ['/assets/vibehosting-logo.png', '/favicon.png', '/favicon.ico'].includes(pathname)) {
      send(response, 200, 'image/png', LOGO);
      return;
    }

    if (['GET', 'HEAD'].includes(request.method) && pathname === '/assets/launch.webp') {
      send(response, 200, 'image/webp', LAUNCH);
      return;
    }
    if (['GET', 'HEAD'].includes(request.method) && pathname === '/assets/closed-beta.png') {
      send(response, 200, 'image/png', PREVIEW);
      return;
    }

    if (request.method === 'GET' && PRODUCT_ALIASES.has(pathname)) {
      response.writeHead(308, {'Location': '/', 'Cache-Control': 'no-store'});
      response.end();
      return;
    }
    if (request.method === 'GET' && PRODUCT_PATHS.includes(pathname)) {
      send(response, 200, 'text/html; charset=utf-8', renderProductPage(pathname));
      return;
    }
    if (request.method === 'GET' && pathname === '/') {
      send(response, 200, 'text/html; charset=utf-8', renderHomePage(articles));
      return;
    }
    if (request.method === 'GET' && (pathname === '/articles' || pathname === '/articles/')) {
      send(response, 200, 'text/html; charset=utf-8', renderArticlesIndexPage(articles));
      return;
    }
    if (request.method === 'GET' && pathname.startsWith('/articles/')) {
      const slug = pathname.slice('/articles/'.length);
      const article = articlesBySlug.get(slug);
      if (article) {
        send(response, 200, 'text/html; charset=utf-8', renderArticlePage(article));
        return;
      }
      send(response, 404, 'application/json; charset=utf-8', JSON.stringify({ error: 'not_found' }));
      return;
    }
    if(request.method==='GET' && pathname==='/assets/early-access.js'){
      send(response,200,'application/javascript; charset=utf-8',EARLY_ACCESS_CLIENT);return;
    }

    if (request.method === 'GET' && pathname === '/health') {
      send(response, 200, 'application/json; charset=utf-8', JSON.stringify({ status: 'ok' }));
      return;
    }

    if (request.method === 'GET' && pathname === '/assets/unbounded.ttf') {
      send(response, 200, 'font/ttf', DISPLAY_FONT);
      return;
    }

    if (request.method === 'GET' && pathname === '/downloads/vibehosting-mcp.mjs') {
      send(response, 200, 'application/javascript; charset=utf-8', MCP_BRIDGE);
      return;
    }

    send(response, 404, 'application/json; charset=utf-8', JSON.stringify({ error: 'not_found' }));
  });
}

function send(response, statusCode, contentType, body) {
  response.writeHead(statusCode, {
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(body);
}

function renderHomePage(articles = []) {
  return `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    ${FAVICON_LINK}
    <meta name="color-scheme" content="light">
    <title>ВайбХостинг — закрытая бета хостинга для проектов с ИИ</title>
    <link rel="canonical" href="${CANONICAL_SITE}/">
    <meta name="description" content="Опубликуйте приложение из диалога с AI-агентом. Проверьте план и подтвердите запуск. В закрытой бете один проект на 7 дней бесплатно.">
    <meta property="og:type" content="website">
    <meta property="og:url" content="${CANONICAL_SITE}/">
    <meta property="og:title" content="ВайбХостинг — закрытая бета">
    <meta property="og:description" content="Написал. Подтвердил. Опубликовал. Запустите один проект через AI-агента на 7 дней бесплатно.">
    <meta property="og:image" content="${CANONICAL_SITE}/assets/closed-beta.png">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="675">
    <meta property="og:image:alt" content="ВайбХостинг. Закрытая бета · 3 места. Запустите проект через AI-агента.">
    <meta name="twitter:card" content="summary_large_image">
    <style>
      @font-face { font-family: "Unbounded"; src: url("/assets/unbounded.ttf") format("truetype"); font-style: normal; font-weight: 200 900; font-display: swap; }
      :root {
        --paper: #f3ead6;
        --ink: #171717;
        --red: #ef4d36;
        --blue: #2355f4;
        --violet: #382c65;
        --muted: #625d52;
        --rule: rgba(23, 23, 23, .28);
        --space: clamp(20px, 4vw, 58px);
        font-family: "Avenir Next", Avenir, "Gill Sans", sans-serif;
        color: var(--ink);
        background: var(--paper);
        scroll-behavior: smooth;
      }
      * { box-sizing: border-box; }
      ::selection { color: var(--paper); background: var(--blue); }
      html { min-width: 320px; }
      body { margin: 0; overflow-x: hidden; background: var(--paper); }
      a { color: inherit; text-decoration-thickness: 2px; text-underline-offset: 4px; }
      a:focus-visible, button:focus-visible { outline: 4px solid var(--blue); outline-offset: 4px; }
      .sheet { width: min(1440px, 100%); margin: 0 auto; overflow: hidden; }
      .topline { display: flex; justify-content: space-between; align-items: center; min-height: 72px; padding: 0 var(--space); border-bottom: 1px solid var(--ink); font-weight: 800; }
      .brand { font-size: 19px; letter-spacing: -.02em; text-decoration: none; }
      ${BRAND_STYLES}
      .brand, h1, h2, h3, .action { font-family: "Unbounded", sans-serif; }
      .topline nav { display: flex; gap: 24px; align-items: center; font-size: 14px; }
      .topline nav a { text-decoration: none; }
      .status { display: inline-flex; gap: 8px; align-items: center; font-variant-numeric: tabular-nums; }
      .status::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: #258a4b; }
      .hero { display: grid; grid-template-columns: 58% 42%; position: relative; isolation: isolate; padding: clamp(42px, 5vw, 72px) var(--space); border-bottom: 1px solid var(--ink); }
      .launch { grid-column: 2; grid-row: 1 / 3; align-self: center; }
      .launch::before, .launch::after { content: ""; position: absolute; z-index: -1; right: 0; }
      .launch::before { top: 0; width: 35%; height: 75%; background: radial-gradient(#17171744 1px, transparent 1.5px) 0 0 / 8px 8px, var(--red); clip-path: polygon(25% 0,100% 0,100% 100%,0 80%); }
      .launch::after { top: 32%; width: 40%; height: 46%; background: var(--blue); mix-blend-mode: multiply; clip-path: polygon(0 18%,100% 0,100% 82%,6% 100%); }
      .launch img { display: block; width: 100%; height: auto; }
      h1 { margin: 0; font-size: min(5.85vw, 84px); line-height: .98; letter-spacing: -.045em; font-weight: 900; }
      h1 span { color: var(--blue); }
      .hero-copy { margin-top: clamp(24px, 3vw, 44px); max-width: 550px; }
      .hero-copy p { margin: 0 0 18px; font-size: clamp(19px, 1.75vw, 26px); line-height: 1.3; letter-spacing: -.02em; }
      .hero-copy .terms { font-size: clamp(15px, 1.25vw, 18px); font-weight: 700; }
      .action { display: inline-flex; align-items: center; min-height: 52px; padding: 0 20px; border: 2px solid var(--ink); background: var(--ink); color: var(--paper); text-decoration: none; font-weight: 850; transition: transform .18s ease-out, background .18s ease-out, color .18s ease-out; }
      .action:hover { transform: translateY(-3px); background: var(--blue); }
      .mechanism { display: grid; grid-template-columns: 48% 52%; min-height: 720px; border-bottom: 1px solid var(--ink); }
      .section-copy { padding: 78px var(--space); border-right: 1px solid var(--ink); }
      h2 { max-width: 780px; margin: 0 0 28px; font-size: clamp(46px, 7vw, 96px); line-height: .92; letter-spacing: -.04em; }
      .section-copy h2 { font-size: min(4.5vw, 64px); }
      .turn p, .confirm, .boundary li { overflow-wrap: anywhere; }
      .section-copy > p { max-width: 52ch; margin: 0; color: var(--muted); font-size: 19px; line-height: 1.55; }
      .conversation { display: flex; flex-direction: column; justify-content: center; gap: 0; padding: 58px var(--space); background: var(--ink); color: var(--paper); }
      .turn { display: grid; grid-template-columns: 110px 1fr; gap: 22px; padding: 24px 0; border-top: 1px solid rgba(243,234,214,.3); }
      .turn:last-child { border-bottom: 1px solid rgba(243,234,214,.3); }
      .speaker { color: #ff9c86; font: 700 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; text-transform: uppercase; letter-spacing: .08em; }
      .turn:nth-child(even) .speaker { color: #9ab0ff; }
      .turn p { margin: 0; font-size: clamp(17px, 2vw, 25px); line-height: 1.35; }
      code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .88em; }
      .confirm { display: inline-block; margin-top: 12px; padding: 8px 10px; color: var(--ink); background: #ffb9a9; font-weight: 800; }
      .path { padding: 88px var(--space) 104px; border-bottom: 1px solid var(--ink); }
      .steps { display: grid; grid-template-columns: repeat(3, 1fr); margin-top: 58px; border-top: 1px solid var(--ink); }
      .step { min-height: 280px; padding: 28px 30px 34px 0; border-bottom: 1px solid var(--ink); }
      .step + .step { padding-left: 30px; border-left: 1px solid var(--ink); }
      .step strong { display: block; margin-bottom: 54px; color: var(--blue); font: 800 15px/1 ui-monospace, SFMono-Regular, Menlo, monospace; }
      .step h3 { margin: 0 0 16px; font-size: 28px; letter-spacing: -.025em; }
      .step p { max-width: 34ch; margin: 0; color: var(--muted); line-height: 1.55; }
      .boundary { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid var(--ink); }
      .boundary > div { padding: 82px var(--space); }
      .boundary > div:first-child { background: var(--blue); color: white; }
      .boundary > div:last-child { background: var(--red); }
      .boundary h2 { font-size: clamp(42px, 5.8vw, 78px); }
      .boundary ul { margin: 44px 0 0; padding: 0; list-style: none; border-top: 1px solid currentColor; }
      .boundary li { display: flex; justify-content: space-between; gap: 18px; padding: 15px 0; border-bottom: 1px solid currentColor; font-weight: 760; }
      .boundary li::after { content: "✓"; }
      .boundary .later li::after { content: "—"; }
      .articles { padding: 84px var(--space) 96px; border-bottom: 1px solid var(--ink); }
      .articles-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 28px; flex-wrap: wrap; }
      .articles-head p { max-width: 56ch; margin: 0; color: var(--muted); font-size: 19px; line-height: 1.55; }
      .article-grid { display: grid; grid-template-columns: repeat(3, 1fr); margin-top: 48px; border-top: 1px solid var(--ink); }
      .article-card { display: flex; flex-direction: column; min-height: 250px; padding: 26px 28px 28px 0; border-bottom: 1px solid var(--ink); }
      .article-card + .article-card { padding-left: 28px; border-left: 1px solid var(--ink); }
      .article-card:nth-child(3n + 1) { padding-left: 0; border-left: 0; }
      .article-meta { display: flex; justify-content: space-between; gap: 12px; font: 700 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; text-transform: uppercase; letter-spacing: .08em; color: var(--blue); }
      .article-meta time { color: var(--muted); }
      .article-card h3 { margin: 18px 0 12px; font-size: 22px; line-height: 1.2; letter-spacing: -.02em; }
      .article-card h3 a { text-decoration: none; }
      .article-card h3 a:hover { color: var(--blue); }
      .article-card p { margin: 0 0 22px; color: var(--muted); line-height: 1.55; flex: 1; }
      .article-more { font: 700 13px/1 ui-monospace, SFMono-Regular, Menlo, monospace; text-transform: uppercase; letter-spacing: .06em; text-decoration: none; }
      .article-more:hover { color: var(--blue); }
      .early { display: grid; grid-template-columns: 1.2fr .8fr; min-height: 540px; }
      .early-main { padding: 90px var(--space); }
      .early h2 { margin-bottom: 34px; }
      .early-main summary { font-size: 18px; font-weight: bold; cursor: pointer; }
      .early-main p { max-width: 56ch; color: var(--muted); font-size: 19px; line-height: 1.55; }
      .early-side { display: flex; flex-direction: column; justify-content: space-between; padding: 40px var(--space); border-left: 1px solid var(--ink); background-color: rgba(239,77,54,.08); background-image: radial-gradient(rgba(23,23,23,.32) 1px, transparent 1.5px); background-size: 10px 10px; }
      .early-side .action { align-self: flex-start; font-size: 18px; }
      .early-side { background-image: none; }
      .request-form { display: grid; gap: 20px; margin-top: 24px; }
      .request-form[hidden] { display: none; }
      .request-form label { display: grid; gap: 8px; font-weight: 700; }
      .request-form input:not([type="checkbox"]), .request-form textarea { width: 100%; border: 1px solid var(--ink); border-radius: 0; padding: 14px; background: var(--paper); color: var(--ink); font: inherit; font-size: 18px; caret-color: var(--blue); }
      .request-form textarea { min-height: 120px; resize: vertical; }
      .request-form input:focus-visible, .request-form textarea:focus-visible { outline: 3px solid var(--blue); outline-offset: 3px; }
      .request-form .consent { display: flex; align-items: flex-start; gap: 10px; font-size: 15px; font-weight: 500; line-height: 1.45; }
      .consent input { width: 20px; height: 20px; flex: 0 0 auto; accent-color: var(--blue); }
      .request-form button { cursor: pointer; font-size: 15px; justify-content: center; }
      .request-form button:disabled { opacity: .65; cursor: wait; transform: none; }
      .honeypot { display: none !important; }
      .request-status { font-size: 18px; line-height: 1.5; margin: 18px 0 0; }
      .request-status[data-state="error"] { color: #8b2418; }
      .request-status[data-state="success"] { border-top: 2px solid var(--ink); padding-top: 20px; }
      footer { display: flex; justify-content: space-between; gap: 28px; padding: 24px var(--space); border-top: 1px solid var(--ink); font-size: 13px; }
      @media (max-width: 820px) {
        .topline nav a:not(.status) { display: none; }
        .hero { display: block; padding-block: 32px; }
        h1 { font-size: min(9.6vw, 72px); }
        .launch { position: relative; margin: 16px calc(-1 * var(--space)) 0; }
        .launch img { width: min(67%, 360px); margin: auto; }
        .launch::before { width: 70%; }
        .launch::after { width: 90%; }
        .hero-copy { max-width: none; }
        .section-copy h2 { font-size: min(8vw, 56px); }
        .mechanism, .boundary, .early { grid-template-columns: 1fr; }
        .section-copy { border-right: 0; border-bottom: 1px solid var(--ink); }
        .steps, .article-grid { grid-template-columns: 1fr; }
        .step + .step, .article-card, .article-card + .article-card { padding-left: 0; padding-right: 0; border-left: 0; }
        .early-side { min-height: 320px; border-left: 0; border-top: 1px solid var(--ink); }
      }
      @media (max-width: 520px) {
        .topline { min-height: 60px; }
        .topline nav { gap: 10px; }
        .status { font-size: 12px; gap: 5px; }
        .brand { font-size: clamp(12px, 3.8vw, 15px); gap: 4px; }
        .brand img { width: 30px; height: 30px; }
        .hero-copy .action { width: 100%; padding-inline: 5px; justify-content: center; font-size: clamp(13px, 3.8vw, 16px); }
        h2, .boundary h2 { font-size: 8vw; }
        .turn { grid-template-columns: 1fr; gap: 8px; }
        .section-copy, .conversation, .path, .boundary > div, .early-main { padding-top: 60px; padding-bottom: 64px; }
        footer { flex-direction: column; }
      }
      @media (prefers-reduced-motion: reduce) {
        :root { scroll-behavior: auto; }
        *, *::before, *::after { transition-duration: .01ms !important; animation-duration: .01ms !important; animation-iteration-count: 1 !important; }
      }
      h1.product-heading { max-width: 24ch; font-size: clamp(30px, 4.4vw, 64px); line-height: 1.12; overflow-wrap: break-word; }
      .hero-copy .action { margin: 0 8px 12px 0; }
    </style>
  </head>
  <body>
    <div class="sheet">
      <header class="topline">
        ${brandLink('#top')}
        <nav aria-label="Основная навигация">
          <a href="#how">Как работает</a>
          <a href="#scope">Что умеет</a>
          <a href="#articles">Статьи</a>
          <a class="status" href="#early-access">Закрытая бета</a>
        </nav>
      </header>
      <main id="top">
        <section class="hero" aria-labelledby="hero-title">
          <h1 id="hero-title" class="product-heading">Хостинг для приложений,<br>созданных с помощью ИИ</h1>
          <div class="launch"><img src="/assets/launch.webp" width="1482" height="1062" alt=""></div>
          <div class="hero-copy">
            <p>Создаёте приложение с помощью ИИ? Опубликуйте его прямо из диалога с AI-агентом. Настраивать сервер не нужно.</p>
            <p>Написал. Подтвердил. Опубликовал.</p>
            <p class="terms">Закрытая бета: первая группа — до 3 участников. Один проект на 7 дней бесплатно по приглашению.<br>Публичный HTTPS-адрес.</p>
            <a class="action" href="#early-access">Стать бета-тестировщиком</a>
            <a class="action" href="/examples">Посмотреть пример</a>
          </div>
        </section>

        <section class="mechanism" id="how" aria-labelledby="mechanism-title">
          <div class="section-copy">
            <h2 id="mechanism-title">Деплой становится разговором.</h2>
            <p>Не панель с сотней настроек и не набор команд из чужого README. Агент видит проект, объясняет границы и действует только после точного подтверждения.</p>
          </div>
          <div class="conversation" aria-label="Пример публикации через MCP">
            <div class="turn"><span class="speaker">Вы</span><p>Опубликуй этот проект.</p></div>
            <div class="turn"><span class="speaker">ВайбХостинг</span><p>Нашёл stateless HTTP-приложение: корневой <code>Dockerfile</code>, порт 8080, <code>/health</code>. Подготовил изолированный релиз.</p></div>
            <div class="turn"><span class="speaker">План</span><p>Загрузить готовый образ по неизменяемому digest → запустить контейнер → проверить health check и HTTPS → сохранить предыдущую версию для отката.</p></div>
            <div class="turn"><span class="speaker">Подтверждение</span><p>Выполнить только этот план. Агент получает точную фразу из актуального плана.</p></div>
            <div class="turn"><span class="speaker">Результат</span><p><a href="/examples">Проверенный пример: выпуск этого сайта через MCP</a>. Сокращённый пересказ шагов, не дословная переписка.</p></div>
          </div>
        </section>

        <section class="path" aria-labelledby="path-title">
          <h2 id="path-title">Три шага вместо новой профессии.</h2>
          <div class="steps">
            <article class="step"><strong>INPUT</strong><h3>Подключите проект</h3><p>Передайте манифест и готовый публичный образ в GHCR. Сборку агент готовит отдельно: сервис пока не собирает код из Git.</p></article>
            <article class="step"><strong>CONFIRM</strong><h3>Увидьте точный план</h3><p>Что будет запущено, как проверится новая версия и что останется для отката — до первого изменения.</p></article>
            <article class="step"><strong>LIVE</strong><h3>Получите адрес</h3><p>Успехом считается не завершившийся скрипт, а живой HTTPS-адрес с прошедшим health check.</p></article>
          </div>
        </section>

        <section class="boundary" id="scope" aria-label="Границы первой версии">
          <div>
            <h2>Что уже входит.</h2>
            <ul><li>Stateless HTTP</li><li>Готовый образ по digest</li><li>Один публичный порт</li><li>Health check</li><li>Регистрация через MCP</li></ul>
          </div>
          <div class="later">
            <h2>Что пока оставляем людям.</h2>
            <ul><li>Базы и миграции</li><li>Persistent volumes</li><li>Собственные домены</li><li>Секреты приложения</li><li>Автооткат временно недоступен: обновляем раннер</li></ul>
          </div>
        </section>
${renderArticlesSection(articles)}

        <section class="early" id="early-access" aria-labelledby="early-title">
          <div class="early-main">
            <h2 id="early-title">Заявка на закрытую бету.</h2>
            <p>Первая группа — до 3 участников. Оставьте заявку, и мы напишем вам на почту, чтобы обсудить проект. Приглашение отправим отдельно, если проект подходит и есть место. Это не счётчик свободных мест.</p>
            <details><summary>Что понадобится для запуска?</summary>
              <p>Вы подключаете MCP к AI-агенту и используете одноразовое приглашение для регистрации. Для запуска нужны публичный Git-репозиторий, готовый публичный образ в GHCR и health endpoint. На 7 дней бесплатно даём один проект с 256 МБ памяти и 0,5 CPU. После запуска вы получите публичный адрес по HTTPS.</p>
              <p><a href="/downloads/vibehosting-mcp.mjs" download>Скачать MCP-клиент</a> · Нужен Node.js 24. <a href="https://github.com/InnokentyB/LLMDevOpsDemoApp#подключение-mcp-для-участников">Инструкция подключения</a></p>
            </details>
          </div>
          <div class="early-side">
            <form id="early-access-form" class="request-form" data-entry-paths="${['/articles', ...articles.map(a => '/articles/' + a.slug), ...PRODUCT_PATHS].join('|')}">
              <p id="request-source" hidden style="overflow-wrap:anywhere"></p>
              <label for="request-name">Как вас зовут<input id="request-name" name="name" autocomplete="name" maxlength="120" required></label>
              <label for="request-email">Email для ответа<input id="request-email" name="email" type="email" autocomplete="email" maxlength="254" required></label>
              <label for="request-message">Что хотите развернуть? <small>Необязательно. Не указывайте пароли и ключи.</small><textarea id="request-message" name="message" maxlength="2000"></textarea></label>
              <label class="honeypot" aria-hidden="true">Ваш сайт<input name="website" tabindex="-1" autocomplete="off"></label>
              <label class="consent"><input name="consent" type="checkbox" required>Разрешаю передать имя, email и описание проекта в CRM команды ВайбХостинга для ответа по этой заявке. Без подписки на рассылку.</label>
              <button class="action" type="submit">Отправить заявку</button>
            </form>
            <p id="request-status" class="request-status" role="status" aria-live="polite" tabindex="-1"></p>
            <noscript>Для отправки заявки включите JavaScript в браузере.</noscript>
          </div>
        </section>
      </main>
      <footer><span>ВайбХостинг — MCP-native публикация приложений.</span><span>Написал. Подтвердил. Опубликовал.</span></footer>
    </div>
    <script src="/assets/early-access.js" defer></script>
  </body>
</html>`;
}
