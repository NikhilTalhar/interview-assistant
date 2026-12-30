import * as fs from 'fs';
import * as path from 'path';
import type { TranscriptEntry } from '../audio/TranscriptEngine';

export interface ActionItem {
  task: string;
  owner: string;
  due: string;
}

export interface FollowUpEmailDraft {
  subject: string;
  body: string;
}

export interface MeetingWrapUp {
  title: string;
  executiveSummary: string;
  keyPoints: string[];
  actionItems: ActionItem[];
  commitments: string[];
  followUpEmail: FollowUpEmailDraft;
}

export interface SavedSession {
  id: string;
  createdAt: number;
  updatedAt: number;
  mode: string;
  title: string;
  transcript: TranscriptEntry[];
  wrapUp: MeetingWrapUp | null;
}

/**
 * Local-first JSON persistence store for conversations, summaries, and email drafts.
 * Uses atomic temp-file writes and recovers gracefully from missing or corrupted files.
 */
export class SessionStore {
  private readonly filePath: string;
  private sessions: SavedSession[] = [];

  constructor(filePath: string) {
    this.filePath = filePath;
    this.load();
  }

  public getFilePath(): string {
    return this.filePath;
  }

  public save(record: SavedSession): SavedSession {
    const idx = this.sessions.findIndex((s) => s.id === record.id);
    const saved: SavedSession = {
      ...record,
      updatedAt: Date.now(),
    };

    if (idx >= 0) {
      this.sessions[idx] = saved;
    } else {
      this.sessions.push(saved);
    }

    this.sessions.sort((a, b) => b.updatedAt - a.updatedAt);
    this.persist();
    return saved;
  }

  public list(query?: string): SavedSession[] {
    const q = (query || '').trim().toLowerCase();
    if (!q) {
      return this.sessions.map((s) => ({ ...s }));
    }

    return this.sessions
      .filter((s) => {
        const haystack = [
          s.title,
          s.mode,
          s.wrapUp?.executiveSummary || '',
          s.wrapUp?.followUpEmail?.subject || '',
          ...(s.wrapUp?.keyPoints || []),
          ...s.transcript.map((t) => t.text),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .map((s) => ({ ...s }));
  }

  public get(id: string): SavedSession | null {
    const found = this.sessions.find((s) => s.id === id);
    return found ? { ...found } : null;
  }

  public delete(id: string): boolean {
    const before = this.sessions.length;
    this.sessions = this.sessions.filter((s) => s.id !== id);
    if (this.sessions.length === before) {
      return false;
    }
    this.persist();
    return true;
  }

  public clearAll(): void {
    this.sessions = [];
    this.persist();
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) {
        this.sessions = [];
        return;
      }
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.sessions = parsed.filter(
          (item) => item && typeof item.id === 'string' && Array.isArray(item.transcript)
        );
        this.sessions.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      } else {
        this.sessions = [];
      }
    } catch (err) {
      console.warn('SessionStore: Failed to read sessions file, starting clean.', err);
      this.sessions = [];
    }
  }

  private persist(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.sessions, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.filePath);
  }
}

export function formatSessionMarkdown(session: SavedSession): string {
  const lines: string[] = [];
  lines.push(`# ${session.title}`);
  lines.push(`- **Mode:** ${session.mode}`);
  lines.push(`- **Saved:** ${new Date(session.updatedAt).toISOString()}`);
  lines.push('');

  if (session.wrapUp) {
    if (session.wrapUp.executiveSummary) {
      lines.push('## Summary');
      lines.push(session.wrapUp.executiveSummary);
      lines.push('');
    }
    if (session.wrapUp.keyPoints.length) {
      lines.push('## Key Points');
      for (const kp of session.wrapUp.keyPoints) lines.push(`- ${kp}`);
      lines.push('');
    }
    if (session.wrapUp.actionItems.length) {
      lines.push('## Action Items');
      for (const ai of session.wrapUp.actionItems) {
        const meta = [ai.owner, ai.due].filter(Boolean).join(' • ');
        lines.push(`- [ ] ${ai.task}${meta ? ` (${meta})` : ''}`);
      }
      lines.push('');
    }
    if (session.wrapUp.commitments.length) {
      lines.push('## Commitments');
      for (const c of session.wrapUp.commitments) lines.push(`- ${c}`);
      lines.push('');
    }
    if (session.wrapUp.followUpEmail?.subject || session.wrapUp.followUpEmail?.body) {
      lines.push('## Follow-Up Email Draft');
      lines.push(`**Subject:** ${session.wrapUp.followUpEmail.subject}`);
      lines.push('');
      lines.push(session.wrapUp.followUpEmail.body);
      lines.push('');
    }
  }

  if (session.transcript.length) {
    lines.push('## Transcript');
    for (const t of session.transcript) {
      lines.push(`- **${t.source === 'you' ? 'You' : 'Other'}:** ${t.text}`);
    }
  }

  return lines.join('\n').trim() + '\n';
}
