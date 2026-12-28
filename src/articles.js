import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FAVICON_LINK, BRAND_STYLES, brandLink } from './branding.js';

const DEFAULT_ARTICLES_DIR = new URL('../content/articles/', import.meta.url);
const SAFE_SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeHref(url) {
  return /^(?:https?:\/\/|\/(?!\/))/.test(url);
}

export function renderInlineMarkdown(text) {
  const tokens = [];
  const stash = (html) => {
    const id = `\u0000T${tokens.length}\u0000`;
    tokens.push(html);
    return id;
  };

  let out = String(text);
  out = out.replace(/`([^`]+)`/g, (_, code) => stash(`<code>${escapeHtml(code)}</code>`));
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
    if (!isSafeHref(href)) return escapeHtml(label);
    const attrs = href.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : '';
    return stash(`<a href="${escapeHtml(href)}"${attrs}>${escapeHtml(label)}</a>`);
  });
  out = escapeHtml(out);
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out.replace(/\u0000T(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] ?? '');
}

export function renderMarkdown(markdown) {
  const lines = String(markdown).replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    if (line.trim().startsWith('```')) {
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    const heading = /^(#{2,3})\s+(.+)$/.exec(line.trim());
    if (heading) {
      const tag = heading[1].length === 2 ? 'h2' : 'h3';
      html.push(`<${tag}>${renderInlineMarkdown(heading[2].trim())}</${tag}>`);
      i++;
      continue;
    }

    if (line.trim().startsWith('> ')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoteLines.push(lines[i].trim().slice(2));
        i++;
      }
      html.push(`<blockquote><p>${renderInlineMarkdown(quoteLines.join(' '))}</p></blockquote>`);
      continue;
    }

    if (/^[-*]\s+/.test(line.trim())) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(`<li>${renderInlineMarkdown(lines[i].trim().replace(/^[-*]\s+/, ''))}</li>`);
        i++;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !/^#{2,3}\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('> ') &&
      !/^[-*]\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    html.push(`<p>${renderInlineMarkdown(paraLines.join(' '))}</p>`);
  }

  return html.join('\n');
}

export function parseArticleFile(slug, rawContent) {
  if (!SAFE_SLUG.test(slug)) throw new Error(`Invalid article slug: ${slug}`);
  const normalized = String(rawContent).replace(/\r\n/g, '\n');
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(normalized);
  if (!match) throw new Error(`Article ${slug} is missing YAML frontmatter.`);

  const meta = {};
  for (const line of match[1].split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const sep = trimmed.indexOf(':');
    if (sep === -1) continue;
    const key = trimmed.slice(0, sep).trim();
    let value = trimmed.slice(sep + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    meta[key] = value;
  }

  if (!meta.title || !meta.date || !/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) {
    throw new Error(`Article ${slug} must declare title and YYYY-MM-DD date.`);
  }

  let bodyMarkdown = match[2].trim();
  const summary = meta.summary || bodyMarkdown.split('\n\n')[0].replace(/[#>*`[\]]/g, '').slice(0, 180);
  // The lead already displays this exact text. Keep every following word and
  // leave the original Markdown intact; do not infer semantic duplicates.
  if (bodyMarkdown.startsWith(summary) && /^[\s.!?…]|$/.test(bodyMarkdown.slice(summary.length, summary.length + 1))) {
    bodyMarkdown = bodyMarkdown.slice(summary.length).trimStart();
  }
  const tag = meta.tag || 'Заметка';

  return Object.freeze({
    slug,
    title: meta.title,
    date: meta.date,
    summary,
    tag,
    bodyHtml: renderMarkdown(bodyMarkdown),
  });
}

export function loadArticles(articlesDir = DEFAULT_ARTICLES_DIR) {
  let entries;
  try {
    entries = readdirSync(articlesDir, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === 'ENOENT') return [];
    throw error;
  }

  const articles = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    const slug = entry.name.slice(0, -3);
    if (!SAFE_SLUG.test(slug)) continue;
    const fileUrlOrPath = articlesDir instanceof URL
      ? new URL(entry.name, articlesDir)
      : join(articlesDir, entry.name);
    const raw = readFileSync(fileUrlOrPath, 'utf8');
    articles.push(parseArticleFile(slug, raw));
  }

  articles.sort((a, b) => (a.date === b.date ? a.slug.localeCompare(b.slug) : b.date.localeCompare(a.date)));
  return Object.freeze(articles);
}

export function formatRuDate(isoDate) {
  const [y, m, d] = isoDate.split('-');
  const months = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const idx = Number(m) - 1;
  return `${Number(d)} ${months[idx] ?? m} ${y}`;
}

export function renderArticlesSection(articles) {
  if (!articles.length) return '';
  const cards = articles.slice(0, 6).map((a) => `
            <article class="article-card">
              <div class="article-meta"><span>${escapeHtml(a.tag)}</span><time datetime="${escapeHtml(a.date)}">${escapeHtml(formatRuDate(a.date))}</time></div>
              <h3><a href="/articles/${escapeHtml(a.slug)}">${escapeHtml(a.title)}</a></h3>
              <p>${escapeHtml(a.summary)}</p>
              <a class="article-more" href="/articles/${escapeHtml(a.slug)}">Читать →</a>
            </article>`).join('');

  return `
        <section class="articles" id="articles" aria-labelledby="articles-title">
          <div class="articles-head">
            <div>
              <h2 id="articles-title">Статьи и заметки.</h2>
              <p>Как устроен деплой из AI-агента, границы безопасности и разборы реальных релизов.</p>
            </div>
            <a class="action" href="/articles">Все статьи (${articles.length})</a>
          </div>
          <div class="article-grid">${cards}
          </div>
        </section>`;
}

export const ARTICLE_PAGE_STYLES = `
      @font-face { font-family: "Unbounded"; src: url("/assets/unbounded.ttf") format("truetype"); font-style: normal; font-weight: 200 900; font-display: swap; }
      :root {
        --paper: #f3ead6;
        --ink: #171717;
        --red: #ef4d36;
        --blue: #2355f4;
        --muted: #625d52;
        --space: clamp(20px, 4vw, 58px);
        font-family: "Avenir Next", Avenir, "Gill Sans", sans-serif;
        color: var(--ink);
        background: var(--paper);
      }
      * { box-sizing: border-box; }
      body { margin: 0; background: var(--paper); }
      a { color: inherit; text-decoration-thickness: 2px; text-underline-offset: 4px; }
      a:focus-visible { outline: 4px solid var(--blue); outline-offset: 4px; }
      .sheet { width: min(1440px, 100%); margin: 0 auto; min-height: 100vh; display: flex; flex-direction: column; }
      .topline { display: flex; justify-content: space-between; align-items: center; min-height: 72px; padding: 0 var(--space); border-bottom: 1px solid var(--ink); font-weight: 800; }
      .brand, h1, h2, h3, .action { font-family: "Unbounded", sans-serif; }
      .brand { font-size: 19px; letter-spacing: -.02em; text-decoration: none; }
      ${BRAND_STYLES}
      .topline nav { display: flex; gap: 24px; align-items: center; font-size: 14px; }
      .topline nav a { text-decoration: none; }
      main { flex: 1; padding: clamp(44px, 6vw, 84px) var(--space) 90px; }
      .back { display: inline-block; margin-bottom: 28px; font: 700 13px/1 ui-monospace, SFMono-Regular, Menlo, monospace; text-transform: uppercase; letter-spacing: .06em; text-decoration: none; }
      .back:hover { color: var(--blue); }
      .meta { display: flex; gap: 16px; align-items: center; margin-bottom: 18px; font: 700 12px/1 ui-monospace, SFMono-Regular, Menlo, monospace; text-transform: uppercase; letter-spacing: .08em; color: var(--blue); }
      .meta time { color: var(--muted); }
      h1 { max-width: 920px; margin: 0 0 24px; font-size: clamp(34px, 5vw, 68px); line-height: 1.02; letter-spacing: -.03em; }
      .lead { max-width: 64ch; margin: 0 0 42px; font-size: clamp(19px, 2vw, 24px); line-height: 1.45; color: var(--muted); border-bottom: 1px solid var(--ink); padding-bottom: 32px; }
      .prose { max-width: 68ch; font-size: 19px; line-height: 1.65; }
      .prose h2 { margin: 44px 0 16px; font-size: clamp(24px, 3vw, 34px); line-height: 1.12; letter-spacing: -.02em; }
      .prose h3 { margin: 32px 0 12px; font-size: 21px; }
      .prose p { margin: 0 0 20px; }
      .prose ul { margin: 0 0 24px; padding-left: 22px; }
      .prose li { margin-bottom: 10px; }
      .prose blockquote { margin: 28px 0; padding: 16px 22px; border-left: 4px solid var(--blue); background: rgba(35,85,244,.06); }
      .prose blockquote p { margin: 0; }
      .prose code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .88em; padding: 2px 5px; background: rgba(23,23,23,.08); }
      .prose pre { overflow-x: auto; padding: 18px 20px; background: var(--ink); color: var(--paper); margin: 24px 0; }
      .prose pre code { padding: 0; background: none; color: inherit; }
      .article-grid { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid var(--ink); }
      .article-card { display: flex; flex-direction: column; padding: 28px 28px 30px 0; border-bottom: 1px solid var(--ink); }
      .article-card + .article-card { padding-left: 28px; border-left: 1px solid var(--ink); }
      .article-card:nth-child(3n + 1) { padding-left: 0; border-left: 0; }
      .article-card h3 { margin: 16px 0 12px; font-size: 22px; line-height: 1.2; }
      .article-card h3 a { text-decoration: none; }
      .article-card h3 a:hover { color: var(--blue); }
      .article-card p { margin: 0 0 20px; color: var(--muted); line-height: 1.55; flex: 1; }
      .article-meta { display: flex; justify-content: space-between; gap: 12px; font: 700 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; text-transform: uppercase; letter-spacing: .08em; color: var(--blue); }
      .article-meta time { color: var(--muted); }
      .article-more { font: 700 13px/1 ui-monospace, SFMono-Regular, Menlo, monospace; text-transform: uppercase; letter-spacing: .06em; text-decoration: none; }
      .article-more:hover { color: var(--blue); }
      footer { display: flex; justify-content: space-between; gap: 28px; padding: 24px var(--space); border-top: 1px solid var(--ink); font-size: 13px; }
      @media (max-width: 820px) {
        h1 { font-size: clamp(24px, 7.8vw, 34px); overflow-wrap: anywhere; }
        .prose { overflow-wrap: anywhere; }
        .article-grid { grid-template-columns: 1fr; }
        .article-card, .article-card + .article-card { padding-left: 0; padding-right: 0; border-left: 0; }
        footer { flex-direction: column; }
      }`;

export function renderArticlesIndexPage(articles) {
  const cards = articles.map((a) => `
          <article class="article-card">
            <div class="article-meta"><span>${escapeHtml(a.tag)}</span><time datetime="${escapeHtml(a.date)}">${escapeHtml(formatRuDate(a.date))}</time></div>
            <h3><a href="/articles/${escapeHtml(a.slug)}">${escapeHtml(a.title)}</a></h3>
            <p>${escapeHtml(a.summary)}</p>
            <a class="article-more" href="/articles/${escapeHtml(a.slug)}">Читать →</a>
          </article>`).join('');

  return `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    ${FAVICON_LINK}
    <meta name="color-scheme" content="light">
    <meta name="description" content="Статьи и заметки ВайбХостинга о публикации приложений из AI-агента через MCP.">
    <title>Статьи — ВайбХостинг</title>
    <link rel="canonical" href="https://xn--80acbgye4ag1ak4a.xn--p1ai/articles">
    <style>${ARTICLE_PAGE_STYLES}</style>
  </head>
  <body>
    <div class="sheet">
      <header class="topline">
        ${brandLink()}
        <nav aria-label="Основная навигация">
          <a href="/">На главную</a>
          <a href="/?from_page=%2Farticles#early-access">Закрытая бета</a>
        </nav>
      </header>
      <main>
        <a class="back" href="/">← На главную</a>
        <h1>Статьи и заметки.</h1>
        <p class="lead">Короткие разборы о том, как устроена публикация приложений из AI-агента через MCP.</p>
        <p><a href="/deploy-from-github">Публикация из GitHub</a> · <a href="/mcp-hosting">Подключение MCP</a> · <a href="/examples">Проверенный пример</a></p>
        <div class="article-grid">${cards || '<p>Пока статей нет.</p>'}</div>
      </main>
      <footer><span>ВайбХостинг — MCP-native публикация приложений.</span><span>Написал. Подтвердил. Опубликовал.</span></footer>
    </div>
  </body>
</html>`;
}

export function renderArticlePage(article) {
  return `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    ${FAVICON_LINK}
    <meta name="color-scheme" content="light">
    <meta name="description" content="${escapeHtml(article.summary)}">
    <link rel="canonical" href="https://xn--80acbgye4ag1ak4a.xn--p1ai/articles/${escapeHtml(article.slug)}">
    <title>${escapeHtml(article.title)} — ВайбХостинг</title>
    <link rel="stylesheet" href="/assets/opt-in.css">
    <script defer src="/assets/opt-in.js" data-ga="G-FND7L1RSN3" data-ym="115145045"></script>
    <style>${ARTICLE_PAGE_STYLES}</style>
  </head>
  <body>
    <div class="sheet">
      <header class="topline">
        ${brandLink()}
        <nav aria-label="Основная навигация">
          <a href="/articles">Все статьи</a>
          <a href="/?from_page=${encodeURIComponent('/articles/' + article.slug)}#early-access">Закрытая бета</a>
        </nav>
      </header>
      <main>
        <a class="back" href="/articles">← Все статьи</a>
        <div class="meta"><span>${escapeHtml(article.tag)}</span><time datetime="${escapeHtml(article.date)}">${escapeHtml(formatRuDate(article.date))}</time></div>
        <h1>${escapeHtml(article.title)}</h1>
        <p class="lead">${escapeHtml(article.summary)}</p>
        <article class="prose">
${article.bodyHtml}
${productContext(article)}
        </article>
      </main>
      <footer><span>ВайбХостинг — MCP-native публикация приложений.</span><span>Написал. Подтвердил. Опубликовал.</span></footer>
    </div>
  </body>
</html>`;
}

function productContext(article) {
  const text = `${article.title} ${article.slug} ${article.summary}`;
  if (/MCP|агент/i.test(text)) return '<aside><h2>Публикация через агента</h2><p><a href="/mcp-hosting">Как подключить MCP и подтвердить план</a>. <a href="/examples">Пример проверенного выпуска</a>.</p></aside>';
  if (/Docker|GHCR|GitHub|digest|депло|релиз|откат|публикаци|сборк|контейнер/i.test(text)) return '<aside><h2>От сборки к публичному адресу</h2><p><a href="/deploy-from-github">Что подготовить в GitHub перед публикацией</a>. <a href="/examples">Как проверить результат выпуска</a>.</p></aside>';
  return '';
}
