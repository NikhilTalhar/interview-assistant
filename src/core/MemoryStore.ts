import * as fs from 'fs';
import * as path from 'path';

export interface UserProfile {
  name: string;
  role: string;
  company: string;
  writingTone: string;
  preferences: string;
}

export interface MemoryFact {
  id: string;
  fact: string;
  category: 'preference' | 'contact' | 'goal' | 'project' | 'general';
  createdAt: number;
}

interface MemoryData {
  profile: UserProfile;
  facts: MemoryFact[];
}

const DEFAULT_PROFILE: UserProfile = {
  name: '',
  role: '',
  company: '',
  writingTone: 'concise, clear, and warm',
  preferences: '',
};

/**
 * Local-first Personal Memory & User Profile store (R2.2).
 * Persists user identity, communication tone, and durable facts across sessions.
 */
export class MemoryStore {
  private readonly filePath: string;
  private profile: UserProfile = { ...DEFAULT_PROFILE };
  private facts: MemoryFact[] = [];

  constructor(filePath: string) {
    this.filePath = filePath;
    this.load();
  }

  public getProfile(): UserProfile {
    return { ...this.profile };
  }

  public updateProfile(updates: Partial<UserProfile>): UserProfile {
    this.profile = { ...this.profile, ...updates };
    this.persist();
    return this.getProfile();
  }

  public addFact(
    fact: string,
    category: MemoryFact['category'] = 'general'
  ): MemoryFact {
    const cleaned = fact.trim();
    const existing = this.facts.find(
      (f) => f.fact.toLowerCase() === cleaned.toLowerCase()
    );
    if (existing) return existing;

    const item: MemoryFact = {
      id: `mem_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      fact: cleaned,
      category,
      createdAt: Date.now(),
    };
    this.facts.unshift(item);
    this.persist();
    return item;
  }

  public listFacts(query?: string): MemoryFact[] {
    const q = (query || '').trim().toLowerCase();
    if (!q) return this.facts.map((f) => ({ ...f }));
    return this.facts
      .filter((f) => f.fact.toLowerCase().includes(q) || f.category.toLowerCase().includes(q))
      .map((f) => ({ ...f }));
  }

  public deleteFact(id: string): boolean {
    const before = this.facts.length;
    this.facts = this.facts.filter((f) => f.id !== id);
    if (this.facts.length === before) return false;
    this.persist();
    return true;
  }

  /**
   * Formats the user's profile and most recent durable facts for prompt personalization.
   */
  public buildProfileContext(maxFacts = 12): string {
    const lines: string[] = [];
    const p = this.profile;

    if (p.name) lines.push(`User Name: ${p.name}`);
    if (p.role) lines.push(`User Role: ${p.role}`);
    if (p.company) lines.push(`Company: ${p.company}`);
    if (p.writingTone) lines.push(`Preferred Tone: ${p.writingTone}`);
    if (p.preferences) lines.push(`Preferences: ${p.preferences}`);

    const recentFacts = this.facts.slice(0, maxFacts);
    if (recentFacts.length) {
      lines.push('Remembered Personal Facts:');
      for (const f of recentFacts) {
        lines.push(`- [${f.category}] ${f.fact}`);
      }
    }

    if (!lines.length) return '';
    return `USER PROFILE & PERSONAL MEMORY:\n${lines.join('\n')}`;
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as Partial<MemoryData>;
      if (raw.profile && typeof raw.profile === 'object') {
        this.profile = { ...DEFAULT_PROFILE, ...raw.profile };
      }
      if (Array.isArray(raw.facts)) {
        this.facts = raw.facts.filter((f) => f && typeof f.id === 'string' && typeof f.fact === 'string');
      }
    } catch (err) {
      console.warn('MemoryStore: Failed to load store, starting clean.', err);
      this.profile = { ...DEFAULT_PROFILE };
      this.facts = [];
    }
  }

  private persist(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${this.filePath}.tmp`;
    const data: MemoryData = { profile: this.profile, facts: this.facts };
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmp, this.filePath);
  }
}
