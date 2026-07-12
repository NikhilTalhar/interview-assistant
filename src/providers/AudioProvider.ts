import { ContextProvider, ContextResult } from '../core/types';
import { InterviewSession } from '../core/InterviewSession';

export class AudioProvider implements ContextProvider {
  public id = 'audio';
  public enabled = true;
  public priority = 100;

  public async getContext(session: InterviewSession): Promise<ContextResult> {
    return {
      type: 'audio',
      confidence: 1.0,
      content: session.audioTranscript || 'No recent audio transcript available.'
    };
  }
}
