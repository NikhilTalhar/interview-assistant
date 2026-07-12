import type { InterviewSession } from './InterviewSession';

export interface ContextResult {
  type: string;
  confidence: number;
  tokens?: number;
  content: any;
}

export interface ContextProvider {
  id: string;
  enabled: boolean;
  priority: number;
  getContext(session: InterviewSession): Promise<ContextResult>;
}
