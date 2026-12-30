import { extractJsonObject, LLMService } from './LLMService';
import type { ActionItem, MeetingWrapUp } from '../core/SessionStore';

export function buildWrapUpPrompt(mode: string): string {
  return `You are an expert executive assistant creating a post-conversation wrap-up after a ${mode} call.
Extract accurate, concise notes strictly from the provided transcript and context. Do NOT invent names, dates, prices, or promises that were not said.

Return ONLY valid JSON matching this exact schema (no markdown, no extra text):
{
  "title": "Short 4-7 word session title",
  "executiveSummary": "2-4 crisp sentences covering what was discussed and the current outcome",
  "keyPoints": ["Concise key fact or requirement"],
  "actionItems": [
    { "task": "Specific next step", "owner": "You or Other or name if stated", "due": "Date/timeframe if stated, else empty string" }
  ],
  "commitments": ["Any promise or agreement made by either participant"],
  "followUpEmail": {
    "subject": "Clear, natural follow-up email subject",
    "body": "Polite, ready-to-send follow-up email body tailored to the conversation, with placeholders like [Name] only if unknown"
  }
}`;
}

export function parseWrapUpResult(raw: string, fallbackTitle = 'Conversation Wrap-Up'): MeetingWrapUp {
  const parsed = extractJsonObject(raw);

  const toStrings = (val: any): string[] =>
    Array.isArray(val) ? val.map((v) => String(v).trim()).filter(Boolean) : [];

  const toActionItems = (val: any): ActionItem[] => {
    if (!Array.isArray(val)) return [];
    return val
      .map((item) => {
        if (typeof item === 'string') {
          return { task: item.trim(), owner: '', due: '' };
        }
        return {
          task: String(item?.task || '').trim(),
          owner: String(item?.owner || '').trim(),
          due: String(item?.due || '').trim(),
        };
      })
      .filter((item) => item.task.length > 0);
  };

  if (parsed) {
    return {
      title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : fallbackTitle,
      executiveSummary:
        typeof parsed.executiveSummary === 'string' ? parsed.executiveSummary.trim() : '',
      keyPoints: toStrings(parsed.keyPoints),
      actionItems: toActionItems(parsed.actionItems),
      commitments: toStrings(parsed.commitments),
      followUpEmail: {
        subject:
          typeof parsed.followUpEmail?.subject === 'string'
            ? parsed.followUpEmail.subject.trim()
            : `Follow-up: ${fallbackTitle}`,
        body:
          typeof parsed.followUpEmail?.body === 'string'
            ? parsed.followUpEmail.body.trim()
            : '',
      },
    };
  }

  return {
    title: fallbackTitle,
    executiveSummary: raw.trim().slice(0, 600),
    keyPoints: [],
    actionItems: [],
    commitments: [],
    followUpEmail: {
      subject: `Follow-up: ${fallbackTitle}`,
      body: raw.trim(),
    },
  };
}

export class SummaryService {
  private readonly llmService: LLMService;

  constructor(llmService = new LLMService()) {
    this.llmService = llmService;
  }

  public async generateWrapUp(
    apiKey: string,
    transcriptText: string,
    mode: string,
    extraContext: string,
    options: { model?: string; temperature?: number; maxTokens?: number } = {}
  ): Promise<MeetingWrapUp> {
    if (!apiKey) {
      throw new Error('Groq API Key is not set.');
    }
    if (!transcriptText.trim()) {
      throw new Error('No transcript available to summarize.');
    }

    const systemPrompt = buildWrapUpPrompt(mode);
    const userPrompt = [
      extraContext ? `CONTEXT:\n${extraContext}` : '',
      `FULL TRANSCRIPT:\n${transcriptText}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    // Reuse LLMService JSON-safe retry via direct analyzeConversation-compatible fetch
    const response = await this.llmService.getRawCompletion(
      apiKey,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      {
        model: options.model,
        temperature: options.temperature ?? 0.3,
        maxTokens: options.maxTokens ?? 1100,
        jsonMode: true,
      }
    );

    return parseWrapUpResult(response);
  }
}
