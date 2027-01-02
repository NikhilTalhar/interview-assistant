export type ActionTier = 0 | 1 | 2;
export type ActionStatus = 'pending' | 'approved' | 'rejected' | 'executed';

export interface ProposedAction {
  id: string;
  tier: ActionTier;
  kind: 'open_email_draft' | 'export_calendar_ics' | 'save_memory' | 'custom';
  title: string;
  preview: string;
  payload: Record<string, any>;
  status: ActionStatus;
  createdAt: number;
  resolvedAt?: number;
}

/**
 * 3-Tier Human-in-the-Loop Approval Gate (R2.4).
 * Tier 0: Auto (read/search/crawl)
 * Tier 1: Soft Confirm (drafts, calendar export, local notes)
 * Tier 2: Explicit Approve (send email, delete data, external mutations)
 */
export class ActionGate {
  private actions: ProposedAction[] = [];
  private seq = 0;

  public propose(input: {
    tier: ActionTier;
    kind: ProposedAction['kind'];
    title: string;
    preview: string;
    payload: Record<string, any>;
  }): ProposedAction {
    this.seq += 1;
    const action: ProposedAction = {
      id: `act_${Date.now()}_${this.seq}`,
      tier: input.tier,
      kind: input.kind,
      title: input.title.trim(),
      preview: input.preview.trim(),
      payload: input.payload,
      status: input.tier === 0 ? 'approved' : 'pending',
      createdAt: Date.now(),
    };
    this.actions.unshift(action);
    if (this.actions.length > 100) {
      this.actions = this.actions.slice(0, 100);
    }
    return { ...action };
  }

  public list(status?: ActionStatus): ProposedAction[] {
    const filtered = status ? this.actions.filter((a) => a.status === status) : this.actions;
    return filtered.map((a) => ({ ...a }));
  }

  public approve(id: string): ProposedAction | null {
    const found = this.actions.find((a) => a.id === id);
    if (!found || found.status !== 'pending') return null;
    found.status = 'approved';
    found.resolvedAt = Date.now();
    return { ...found };
  }

  public markExecuted(id: string): ProposedAction | null {
    const found = this.actions.find((a) => a.id === id);
    if (!found || found.status !== 'approved') return null;
    found.status = 'executed';
    found.resolvedAt = Date.now();
    return { ...found };
  }

  public reject(id: string): ProposedAction | null {
    const found = this.actions.find((a) => a.id === id);
    if (!found || found.status !== 'pending') return null;
    found.status = 'rejected';
    found.resolvedAt = Date.now();
    return { ...found };
  }
}
