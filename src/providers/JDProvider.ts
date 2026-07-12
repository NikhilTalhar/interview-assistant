import { ContextProvider, ContextResult } from '../core/types';
import { InterviewSession } from '../core/InterviewSession';

export class JDProvider implements ContextProvider {
  public id = 'jd';
  public enabled = true;
  public priority = 70;

  public async getContext(session: InterviewSession): Promise<ContextResult> {
    return {
      type: 'jd',
      confidence: 1.0,
      content: session.jobDescription || 'No job description context provided.'
    };
  }
}
