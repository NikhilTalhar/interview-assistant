export type JobStatus = 'running' | 'completed' | 'failed';

export interface BackgroundJob<T = any> {
  id: string;
  sessionId: string;
  label: string;
  status: JobStatus;
  result?: T;
  error?: string;
  createdAt: number;
  finishedAt?: number;
}

/**
 * Session-scoped async background job queue (R3.2).
 * Prevents long-running tasks from blocking live calls or bleeding results into a newer conversation.
 */
export class BackgroundJobQueue {
  private jobs: BackgroundJob[] = [];
  private seq = 0;
  private readonly onUpdate?: (jobs: BackgroundJob[]) => void;

  constructor(onUpdate?: (jobs: BackgroundJob[]) => void) {
    this.onUpdate = onUpdate;
  }

  public enqueue<T>(
    sessionId: string,
    label: string,
    runner: () => Promise<T>
  ): BackgroundJob<T> {
    this.seq += 1;
    const job: BackgroundJob<T> = {
      id: `job_${Date.now()}_${this.seq}`,
      sessionId,
      label: label.trim(),
      status: 'running',
      createdAt: Date.now(),
    };

    this.jobs.unshift(job);
    if (this.jobs.length > 50) {
      this.jobs = this.jobs.slice(0, 50);
    }
    this.emit();

    Promise.resolve()
      .then(() => runner())
      .then((result) => {
        job.status = 'completed';
        job.result = result;
        job.finishedAt = Date.now();
        this.emit();
      })
      .catch((err: unknown) => {
        job.status = 'failed';
        job.error = err instanceof Error ? err.message : String(err);
        job.finishedAt = Date.now();
        this.emit();
      });

    return { ...job };
  }

  public list(sessionId?: string): BackgroundJob[] {
    const filtered = sessionId
      ? this.jobs.filter((j) => j.sessionId === sessionId)
      : this.jobs;
    return filtered.map((j) => ({ ...j }));
  }

  public get(id: string): BackgroundJob | null {
    const found = this.jobs.find((j) => j.id === id);
    return found ? { ...found } : null;
  }

  /**
   * Returns counts partitioned by whether jobs belong to the active session,
   * ensuring completed jobs from an earlier call never hijack the current view.
   */
  public getSummaryForSession(activeSessionId: string): {
    running: number;
    readyInActiveSession: number;
    readyInOtherSessions: number;
  } {
    let running = 0;
    let readyInActiveSession = 0;
    let readyInOtherSessions = 0;

    for (const j of this.jobs) {
      if (j.status === 'running') {
        running += 1;
      } else if (j.status === 'completed') {
        if (j.sessionId === activeSessionId) readyInActiveSession += 1;
        else readyInOtherSessions += 1;
      }
    }

    return { running, readyInActiveSession, readyInOtherSessions };
  }

  private emit(): void {
    if (this.onUpdate) {
      this.onUpdate(this.list());
    }
  }
}
