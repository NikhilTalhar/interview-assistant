import { ContextProvider, ContextResult } from '../core/types';
import { InterviewSession } from '../core/InterviewSession';

export class ResumeProvider implements ContextProvider {
  public id = 'resume';
  public enabled = true;
  public priority = 50;

  public async getContext(session: InterviewSession): Promise<ContextResult> {
    if (!session.resume) {
      return {
        type: 'resume',
        confidence: 0.0,
        content: null
      };
    }

    return {
      type: 'resume',
      confidence: 1.0,
      content: {
        summary: session.resume.summary,
        skills: session.resume.skills,
        projects: session.resume.projects,
        experience: session.resume.experience
      }
    };
  }
}
