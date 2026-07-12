import { ContextProvider, ContextResult } from '../core/types';
import { InterviewSession } from '../core/InterviewSession';

export class OCRProvider implements ContextProvider {
  public id = 'ocr';
  public enabled = true;
  public priority = 90;

  public async getContext(session: InterviewSession): Promise<ContextResult> {
    return {
      type: 'ocr',
      confidence: session.ocrSnapshot ? 0.95 : 0.0,
      content: session.ocrSnapshot || 'No recent screen OCR text captured.'
    };
  }
}
