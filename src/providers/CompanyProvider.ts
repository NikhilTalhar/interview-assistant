import { ContextProvider, ContextResult } from '../core/types';
import { InterviewSession } from '../core/InterviewSession';

export class CompanyProvider implements ContextProvider {
  public id = 'company';
  public enabled = true;
  public priority = 60;

  public async getContext(session: InterviewSession): Promise<ContextResult> {
    if (!session.company) {
      return {
        type: 'company',
        confidence: 0.0,
        content: null
      };
    }

    return {
      type: 'company',
      confidence: 1.0,
      content: {
        name: session.company.name,
        principles: session.company.principles,
        culture: session.company.culture,
        recentNews: session.company.recentNews
      }
    };
  }
}
