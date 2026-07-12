import { ContextProvider, ContextResult } from '../core/types';
import { InterviewSession } from '../core/InterviewSession';

export class MemoryProvider implements ContextProvider {
  public id = 'memory';
  public enabled = true;
  public priority = 80;

  public async getContext(session: InterviewSession): Promise<ContextResult> {
    // Return last few messages as structured memory content
    const historyCount = session.conversationHistory.length;
    
    // We could summarize here if needed, or simply return the active conversation
    return {
      type: 'memory',
      confidence: historyCount > 0 ? 0.99 : 0.0,
      content: {
        totalTurns: historyCount,
        history: session.conversationHistory.slice(-6) // Include last 6 turns for prompt context
      }
    };
  }
}
