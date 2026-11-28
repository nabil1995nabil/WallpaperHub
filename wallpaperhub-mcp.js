'use strict';

/**
 * WallpaperHub Morocco — public, read-only MCP knowledge server.
 *
 * Tools exposed to ChatGPT:
 *   - search(query): search approved public help articles.
 *   - fetch(id): read one approved public help article.
 *
 * No Supabase client, account token, private message, publish, edit, or delete
 * capability is used in this module.
 */

const path = require('path');
const fs = require('fs');
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { z } = require('zod');

const KNOWLEDGE_FILE = path.join(__dirname, 'knowledge', 'wallpaperhub-knowledge.json');
const PUBLIC_BASE_URL = 'https://wallpaperhub-morocco.vercel.app';

function loadKnowledge() {
  const raw = fs.readFileSync(KNOWLEDGE_FILE, 'utf8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed.articles)) {
    throw new Error('WallpaperHub knowledge file must contain an articles array.');
  }
  return parsed.articles;
}

const knowledge = JSON.parse(fs.readFileSync(KNOWLEDGE_FILE, 'utf8'));
const articles = Array.isArray(knowledge.articles) ? knowledge.articles : [];
const pages = Array.isArray(knowledge.pages) ? knowledge.pages : [];
const articlesById = new Map(articles.map((article) => [article.id, article]));
const pagesById = new Map(pages.map((page) => [page.id, page]));
const pageTitles = new Map(pages.map((page) => [page.id, page.title]));

function normalizeText(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLocaleLowerCase('ar')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function tokenize(value) {
  return normalizeText(value)
    .split(/\s+/)
    .filter((token) => token.length >= 2);
}

function scoreArticle(article, query) {
  const normalizedQuery = normalizeText(query);
  const title = normalizeText(article.title);
  const keywords = normalizeText((article.keywords || []).join(' '));
  const body = normalizeText(article.text);
  const searchable = `${title} ${keywords} ${body}`;
  let score = 0;

  if (normalizedQuery.length >= 3 && title.includes(normalizedQuery)) score += 12;
  if (normalizedQuery.length >= 3 && keywords.includes(normalizedQuery)) score += 9;
  if (normalizedQuery.length >= 3 && body.includes(normalizedQuery)) score += 5;

  for (const token of tokenize(query)) {
    if (title.includes(token)) score += 5;
    else if (keywords.includes(token)) score += 4;
    else if (searchable.includes(token)) score += 1;
  }

  return score;
}

function searchArticles(query) {
  const cleanQuery = String(query || '').trim();
  if (cleanQuery.length < 2 || cleanQuery.length > 400) return [];

  const searchableItems = [
    ...articles.map((item) => ({ ...item, itemType: 'article', text: item.text || '' })),
    ...pages.map((item) => ({ ...item, itemType: 'page', text: [item.summary || '', ...(item.keywords || [])].join(' ') }))
  ];

  return searchableItems
    .map((item) => ({ item, score: scoreArticle(item, cleanQuery) }))
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map(({ item }) => ({
      id: item.id,
      type: item.itemType,
      title: item.title,
      summary: String(item.summary || item.text || '').slice(0, 280),
      url: item.url
    }));
}

function decodeHtmlEntities(value) {
  const named = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    hellip: '…', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘',
    rdquo: '”', ldquo: '“', copy: '©', reg: '®'
  };
  return String(value || '').replace(/&(#x[0-9a-f]+|#\\d+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === '#') {
      const hex = entity[1].toLowerCase() === 'x';
      const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      try { return Number.isFinite(code) ? String.fromCodePoint(code) : match; } catch (_) { return match; }
    }
    return Object.prototype.hasOwnProperty.call(named, entity.toLowerCase()) ? named[entity.toLowerCase()] : match;
  });
}

function extractPublicPageText(html) {
  const withoutNonContent = String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg|canvas|iframe)[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<(br|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/(p|div|section|article|header|footer|nav|main|h[1-6]|li|button|label|option|summary|details|form|fieldset|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[\t\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n');

  return decodeHtmlEntities(withoutNonContent).trim().slice(0, 16000);
}
function inspectPublicPage(pageId) {
  const page = pagesById.get(String(pageId || '').trim());
  if (!page) return null;

  // Only repository-known, public HTML files are eligible; no user-supplied paths or URLs.
  const filename = String(page.file || '');
  if (!/^[a-z0-9-]+\.html$/i.test(filename)) {
    throw new Error('The requested page is not in the public page allowlist.');
  }

  const filePath = path.join(__dirname, filename);
  let pageText = '';
  let sourceMode = 'catalog_summary';
  try {
    if (fs.existsSync(filePath)) {
      pageText = extractPublicPageText(fs.readFileSync(filePath, 'utf8'));
      if (pageText) sourceMode = 'repository_html';
    }
  } catch (error) {
    console.warn('WALLPAPERHUB MCP PAGE READ WARNING:', page.id, error && error.message ? error.message : 'read failed');
  }

  return {
    id: page.id,
    title: page.title,
    url: page.url,
    summary: page.summary,
    sourceMode,
    note: 'This is the public static page structure only. Personalized content, live records, private account data and dynamically loaded content are not included.',
    text: pageText || page.summary
  };
}

function createMcpServer() {
  const server = new McpServer(
    { name: 'wallpaperhub-morocco', version: '0.2.0' },
    {
      instructions: [
        'You are the official public knowledge and help source for WallpaperHub Morocco.',
        'Use list_pages to discover the public site structure. Use search(query) to find relevant articles and page guides. Use fetch(id) for curated instructions and inspect_page(pageId) when you need to inspect the static public structure of a specific page.',
        'Prioritize fetched knowledge and inspected page text over assumptions. Clearly distinguish static page structure from dynamic or account-specific functionality.',
        'Include the returned official source URLs in your answer when relevant. If the available documentation does not establish a detail, say so and direct the user to the support page.',
        'This server is public and read-only. It cannot access account-specific data, private messages, private forums, personal favourites, personal submissions, authentication state, or user records.',
        'Never request or reveal passwords, one-time codes, API keys, secret tokens, or payment details.',
        'There are no tools for publishing, editing, deleting, sending messages, changing settings, managing users, or modifying WallpaperHub data.'
      ].join(' ')
    }
  );

  server.registerTool(
    'search',
    {
      title: 'Search WallpaperHub knowledge',
      description: 'Search official WallpaperHub Morocco help articles and the complete public page index. Returns article or page IDs, summaries and official source URLs; pass the returned ID to fetch.',
      inputSchema: {
        query: z.string().min(2).max(400).describe('The user question or search phrase, in Arabic, Darija, French, or English.')
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false
      }
    },
    async ({ query }) => {
      const results = searchArticles(query);
      return {
        content: [{ type: 'text', text: JSON.stringify({ results }) }]
      };
    }
  );

  server.registerTool(
    'fetch',
    {
      title: 'Read WallpaperHub guidance',
      description: 'Read one curated public help article or one page guide by its ID. For the static HTML text of a page, call inspect_page with the page ID.',
      inputSchema: {
        id: z.string().min(1).max(100).describe('An article or page ID returned by search.')
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false
      }
    },
    async ({ id }) => {
      const cleanId = String(id).trim();
      const article = articlesById.get(cleanId);
      if (article) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              id: article.id,
              type: 'article',
              title: article.title,
              text: article.text,
              url: article.url,
              metadata: {
                language: article.language || 'ar',
                source: 'WallpaperHub Morocco public help knowledge base'
              }
            })
          }]
        };
      }

      const page = pagesById.get(cleanId);
      if (page) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              id: page.id,
              type: 'page',
              title: page.title,
              text: page.summary,
              url: page.url,
              metadata: {
                category: page.category || 'general',
                source: 'WallpaperHub Morocco public page index',
                inspectTool: 'inspect_page'
              }
            })
          }]
        };
      }

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ error: 'Item not found. Search the WallpaperHub public knowledge base first.' })
        }],
        isError: true
      };
    }
  );

  server.registerTool(
    'list_pages',
    {
      title: 'List WallpaperHub pages',
      description: 'List the public WallpaperHub Morocco pages known to the official help index, including page IDs, names, categories and official URLs.',
      inputSchema: {},
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async () => ({
      content: [{
        type: 'text',
        text: JSON.stringify({
          count: pages.length,
          pages: pages.map(({ id, title, category, summary, url }) => ({ id, title, category, summary, url }))
        })
      }]
    })
  );

  server.registerTool(
    'inspect_page',
    {
      title: 'Inspect a public WallpaperHub page',
      description: 'Read the text visible in the static source of one allowlisted public WallpaperHub page. Does not return personal, private, live, or dynamically loaded account content.',
      inputSchema: {
        pageId: z.string().min(1).max(80).describe('A public page ID returned by list_pages, for example settings or community.')
      },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async ({ pageId }) => {
      const result = inspectPublicPage(pageId);
      if (!result) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ error: 'Page not found. Call list_pages to see available public pages.' }) }],
          isError: true
        };
      }
      return { content: [{ type: 'text', text: JSON.stringify(result) }] };
    }
  );

  return server;
}

function registerWallpaperHubMcp(app) {
  if (!app || typeof app.post !== 'function') {
    throw new TypeError('registerWallpaperHubMcp expects an Express app.');
  }

  app.get('/mcp/health', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    return res.json({
      status: 'ok',
      service: 'WallpaperHub Morocco public help MCP',
      version: '0.2.0',
      knowledgeArticles: articles.length,
      indexedPages: pages.length,
      tools: ['search', 'fetch', 'list_pages', 'inspect_page'],
      access: 'public-read-only'
    });
  });

  app.post('/mcp', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    let server;
    let transport;

    try {
      server = createMcpServer();
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.error('WALLPAPERHUB MCP REQUEST ERROR:', error && error.message ? error.message : 'Unknown error');
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'WallpaperHub help service could not process this request.' },
          id: null
        });
      }
    } finally {
      try {
        if (transport && typeof transport.close === 'function') await transport.close();
      } catch (_) {}
      try {
        if (server && typeof server.close === 'function') await server.close();
      } catch (_) {}
    }
  });

  app.get('/mcp', (_req, res) => {
    res.set('Allow', 'POST');
    res.set('Cache-Control', 'no-store');
    return res.status(405).json({
      error: 'This stateless MCP endpoint accepts POST requests only.'
    });
  });

  app.delete('/mcp', (_req, res) => {
    res.set('Allow', 'POST');
    return res.status(405).json({
      error: 'This stateless MCP endpoint does not use sessions.'
    });
  });
}

module.exports = registerWallpaperHubMcp;
