import * as fs from 'fs';
import * as path from 'path';

export interface KnowledgeDoc {
  id: string;
  title: string;
  source: string;
  content: string;
  tags: string[];
  updatedAt: number;
}

export interface Battlecard {
  id: string;
  trigger: string;
  response: string;
  proofPoint: string;
  updatedAt: number;
}

export interface RetrievedChunk {
  docId: string;
  title: string;
  source: string;
  excerpt: string;
  score: number;
}

interface KnowledgeData {
  docs: KnowledgeDoc[];
  battlecards: Battlecard[];
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'her', 'was', 'one',
  'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'its', 'may', 'new', 'now',
  'old', 'see', 'two', 'way', 'who', 'did', 'let', 'put', 'say', 'she', 'too', 'use',
  'with', 'that', 'this', 'from', 'have', 'been', 'will', 'what', 'when', 'your',
  'more', 'they', 'them', 'then', 'than', 'some', 'very', 'just', 'like', 'want',
  'into', 'about', 'would', 'could', 'should', 'there', 'their', 'which', 'other',
]);

function tokenize(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9₹$]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function splitChunks(content: string, chunkSize = 420): string[] {
  const paragraphs = content.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let buf = '';

  for (const para of paragraphs) {
    if (!buf) {
      buf = para;
    } else if (buf.length + para.length + 2 <= chunkSize) {
      buf += `\n\n${para}`;
    } else {
      chunks.push(buf);
      buf = para;
    }
  }
  if (buf) chunks.push(buf);

  // Hard-split oversized single paragraphs
  const finalChunks: string[] = [];
  for (const c of finalChunks.concat(chunks)) {
    if (c.length <= chunkSize * 1.5) {
      finalChunks.push(c);
    } else {
      for (let i = 0; i < c.length; i += chunkSize) {
        finalChunks.push(c.slice(i, i + chunkSize).trim());
      }
    }
  }
  return finalChunks;
}

/**
 * Local-first Knowledge Base & Objection Battlecard store (R2.1).
 * Uses lightweight keyword + overlap scoring for fast, zero-dependency RAG retrieval.
 */
export class KnowledgeBase {
  private readonly filePath: string;
  private docs: KnowledgeDoc[] = [];
  private battlecards: Battlecard[] = [];

  constructor(filePath: string) {
    this.filePath = filePath;
    this.load();
  }

  public addDocument(input: { title: string; source?: string; content: string; tags?: string[] }): KnowledgeDoc {
    const now = Date.now();
    const doc: KnowledgeDoc = {
      id: `doc_${now}_${Math.floor(Math.random() * 1000)}`,
      title: input.title.trim() || 'Untitled Document',
      source: (input.source || input.title || 'manual').trim(),
      content: input.content.trim(),
      tags: (input.tags || []).map((t) => t.trim()).filter(Boolean),
      updatedAt: now,
    };
    this.docs.unshift(doc);
    this.persist();
    return doc;
  }

  public listDocuments(): KnowledgeDoc[] {
    return this.docs.map((d) => ({ ...d }));
  }

  public deleteDocument(id: string): boolean {
    const before = this.docs.length;
    this.docs = this.docs.filter((d) => d.id !== id);
    if (this.docs.length === before) return false;
    this.persist();
    return true;
  }

  public addBattlecard(input: { trigger: string; response: string; proofPoint?: string }): Battlecard {
    const now = Date.now();
    const card: Battlecard = {
      id: `bc_${now}_${Math.floor(Math.random() * 1000)}`,
      trigger: input.trigger.trim(),
      response: input.response.trim(),
      proofPoint: (input.proofPoint || '').trim(),
      updatedAt: now,
    };
    this.battlecards.unshift(card);
    this.persist();
    return card;
  }

  public listBattlecards(): Battlecard[] {
    return this.battlecards.map((b) => ({ ...b }));
  }

  public deleteBattlecard(id: string): boolean {
    const before = this.battlecards.length;
    this.battlecards = this.battlecards.filter((b) => b.id !== id);
    if (this.battlecards.length === before) return false;
    this.persist();
    return true;
  }

  /**
   * Retrieves top relevant document excerpts using token overlap scoring.
   */
  public search(query: string, limit = 4): RetrievedChunk[] {
    const qTokens = Array.from(new Set(tokenize(query)));
    if (!qTokens.length || !this.docs.length) return [];

    const scored: RetrievedChunk[] = [];

    for (const doc of this.docs) {
      const chunks = splitChunks(doc.content);
      const titleTokens = new Set(tokenize(`${doc.title} ${doc.tags.join(' ')}`));

      for (const excerpt of chunks) {
        const cTokens = tokenize(excerpt);
        if (!cTokens.length) continue;
        const cSet = new Set(cTokens);

        let hits = 0;
        let titleHits = 0;
        for (const qt of qTokens) {
          if (cSet.has(qt)) hits += 1;
          if (titleTokens.has(qt)) titleHits += 1;
        }
        if (hits === 0 && titleHits === 0) continue;

        const score = hits * 2 + titleHits * 1.5;
        scored.push({
          docId: doc.id,
          title: doc.title,
          source: doc.source,
          excerpt: excerpt.slice(0, 460),
          score,
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit);
  }

  /**
   * Finds battlecards whose trigger keywords/phrases match the current conversation text.
   */
  public matchBattlecards(transcriptText: string, limit = 3): Battlecard[] {
    const lower = (transcriptText || '').toLowerCase();
    if (!lower.trim() || !this.battlecards.length) return [];

    const matches: Array<{ card: Battlecard; score: number }> = [];

    for (const card of this.battlecards) {
      const triggerLower = card.trigger.toLowerCase();
      if (!triggerLower) continue;

      let score = 0;
      if (lower.includes(triggerLower)) {
        score += 5;
      } else {
        const parts = tokenize(triggerLower);
        for (const p of parts) {
          if (lower.includes(p)) score += 1;
        }
      }

      if (score > 0) {
        matches.push({ card, score });
      }
    }

    matches.sort((a, b) => b.score - a.score);
    return matches.slice(0, limit).map((m) => ({ ...m.card }));
  }

  /**
   * Formats retrieved KB excerpts + triggered battlecards into an evidence-cited prompt block.
   */
  public buildContextBlock(query: string): string {
    const chunks = this.search(query, 4);
    const cards = this.matchBattlecards(query, 3);
    const parts: string[] = [];

    if (chunks.length) {
      parts.push(
        'COMPANY / PERSONAL KNOWLEDGE BASE (cite source title when referencing):\n' +
          chunks.map((c) => `- [Source: ${c.title}] ${c.excerpt}`).join('\n')
      );
    }

    if (cards.length) {
      parts.push(
        'MATCHED OBJECTION / COMPETITOR BATTLECARDS:\n' +
          cards
            .map(
              (b) =>
                `- [Trigger: "${b.trigger}"] Recommended response: ${b.response}` +
                (b.proofPoint ? ` (Proof: ${b.proofPoint})` : '')
            )
            .join('\n')
      );
    }

    return parts.join('\n\n');
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as Partial<KnowledgeData>;
      this.docs = Array.isArray(raw.docs) ? raw.docs : [];
      this.battlecards = Array.isArray(raw.battlecards) ? raw.battlecards : [];
    } catch (err) {
      console.warn('KnowledgeBase: Failed to load store, starting clean.', err);
      this.docs = [];
      this.battlecards = [];
    }
  }

  private persist(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${this.filePath}.tmp`;
    const data: KnowledgeData = { docs: this.docs, battlecards: this.battlecards };
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmp, this.filePath);
  }
}
