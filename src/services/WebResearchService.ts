import fetch from 'node-fetch';

export interface WebPageDigest {
  url: string;
  title: string;
  fetchedAt: string;
  text: string;
  snippets: string[];
  verified: boolean;
}

const PRIVATE_HOST_RE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|0\.0\.0\.0|\[::1\]|169\.254\.)/i;

/**
 * Validates that a URL is public HTTP/HTTPS and blocks SSRF targets (localhost / private LAN).
 */
export function isPublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL((rawUrl || '').trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    if (PRIVATE_HOST_RE.test(parsed.hostname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Converts raw HTML into clean readable text and extracts the page title.
 */
export function htmlToReadableText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';

  const stripped = html
    .replace(/<(script|style|noscript|svg|iframe)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|br|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { title, text: stripped.slice(0, 18_000) };
}

/**
 * Selects the most relevant fact-grounded quote snippets from page text for a user question.
 */
export function extractRelevantSnippets(text: string, question: string, limit = 4): string[] {
  const qTerms = (question || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);

  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25 && s.length <= 420);

  if (!qTerms.length) {
    return sentences.slice(0, limit);
  }

  const scored = sentences
    .map((s) => {
      const lower = s.toLowerCase();
      let hits = 0;
      for (const t of qTerms) {
        if (lower.includes(t)) hits += 1;
      }
      return { s, hits };
    })
    .filter((item) => item.hits > 0)
    .sort((a, b) => b.hits - a.hits);

  return scored.slice(0, limit).map((item) => item.s);
}

/**
 * Live Web Crawler & Fact-Grounded Research Service (R2.5).
 */
export class WebResearchService {
  public async crawlAndExtract(
    url: string,
    question = '',
    options: { timeoutMs?: number } = {}
  ): Promise<WebPageDigest> {
    if (!isPublicHttpUrl(url)) {
      throw new Error('Blocked invalid or private/local URL.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 12_000);

    try {
      const res = await fetch(url.trim(), {
        headers: {
          'User-Agent': 'PersonalAssistantBot/1.0 (+local-desktop)',
          'Accept': 'text/html,text/plain;q=0.9,*/*;q=0.5',
        },
        signal: controller.signal as any,
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }

      const raw = await res.text();
      const { title, text } = htmlToReadableText(raw);
      const snippets = extractRelevantSnippets(text, question, 5);

      return {
        url: url.trim(),
        title: title || url.trim(),
        fetchedAt: new Date().toISOString(),
        text,
        snippets,
        verified: snippets.length > 0,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
