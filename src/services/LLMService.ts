import fetch from 'node-fetch';
import { Message } from '../core/InterviewSession';
import type { OpenAIToolSpec } from '../core/ToolRegistry';

const NON_CHAT_MODEL_RE = /(whisper|orpheus|tts|playai|guard|embed|rerank|moderation|prompt-guard|safeguard)/i;

const PREFERRED_CHAT_MODELS = [
  'llama-3.3-70b-versatile',
  'openai/gpt-oss-120b',
  'llama-3.1-8b-instant',
  'qwen/qwen3-32b',
];

export interface LLMResponse {
  bullets: string[];
  diagram?: string | null;
}

export interface ChecklistItem {
  label: string;
  done: boolean;
  value?: string;
}

export interface IntelligenceSnapshot {
  mode: string;
  summary: string;
  extractedFacts: string[];
  checklist?: ChecklistItem[];
  intentAndTone: string;
  objections: string[];
  missingInfo: string[];
  nextBestQuestion: string;
  suggestedResponse: string;
}

export function filterChatModels(models: Array<{ id: string; active?: boolean }>): string[] {
  const valid = models
    .filter((m) => m && m.active !== false && typeof m.id === 'string' && !NON_CHAT_MODEL_RE.test(m.id))
    .map((m) => m.id);

  const unique = Array.from(new Set(valid));
  unique.sort((a, b) => {
    const ai = PREFERRED_CHAT_MODELS.indexOf(a);
    const bi = PREFERRED_CHAT_MODELS.indexOf(b);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.localeCompare(b);
  });
  return unique;
}

export function extractJsonObject(raw: string): Record<string, any> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const direct = JSON.parse(trimmed);
    return direct && typeof direct === 'object' ? direct : null;
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      const parsed = JSON.parse(match[0]);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }
}

export class LLMService {
  /**
   * Public chat completion helper with automatic retry if Groq rejects strict json_object validation.
   */
  public async getRawCompletion(
    apiKey: string,
    messages: Array<{ role: string; content: string }>,
    options: { model?: string; temperature?: number; maxTokens?: number; jsonMode?: boolean } = {}
  ): Promise<string> {
    return this.requestChat(apiKey, messages, options);
  }

  /**
   * Single-turn chat completion with native OpenAI/Groq tool-calling support (R3.1).
   */
  public async chatWithTools(
    apiKey: string,
    messages: Array<Record<string, any>>,
    tools: OpenAIToolSpec[],
    options: { model?: string; temperature?: number; maxTokens?: number } = {}
  ): Promise<{
    content: string | null;
    toolCalls: Array<{ id: string; name: string; arguments: string }>;
  }> {
    if (!apiKey) {
      throw new Error('Groq API Key is not set.');
    }

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: options.model || 'llama-3.3-70b-versatile',
        messages,
        tools: tools.length ? tools : undefined,
        tool_choice: tools.length ? 'auto' : undefined,
        temperature: options.temperature ?? 0.3,
        max_tokens: options.maxTokens ?? 1000,
      }),
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `API Error: ${res.statusText} (${res.status})`);
    }

    const msg = data?.choices?.[0]?.message || {};
    const toolCalls = Array.isArray(msg.tool_calls)
      ? msg.tool_calls.map((tc: any) => ({
          id: String(tc.id || ''),
          name: String(tc.function?.name || ''),
          arguments: String(tc.function?.arguments || '{}'),
        }))
      : [];

    return {
      content: typeof msg.content === 'string' ? msg.content : null,
      toolCalls,
    };
  }

  /**
   * Low-level chat completion helper with automatic retry if Groq rejects strict json_object validation.
   */
  private async requestChat(
    apiKey: string,
    messages: Array<{ role: string; content: string }>,
    options: { model?: string; temperature?: number; maxTokens?: number; jsonMode?: boolean } = {}
  ): Promise<string> {
    const model = options.model || 'llama-3.3-70b-versatile';
    const temperature = options.temperature ?? 0.5;
    const maxTokens = options.maxTokens ?? 900;
    const jsonMode = options.jsonMode ?? true;

    const doFetch = async (useJsonMode: boolean) => {
      const body: Record<string, any> = {
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
      };
      if (useJsonMode) {
        body.response_format = { type: 'json_object' };
      }

      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
      });

      const data: any = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, statusText: res.statusText, data };
    };

    let attempt = await doFetch(jsonMode);

    // Retry once without strict json_object mode if Groq returns a JSON validation error
    if (
      !attempt.ok &&
      jsonMode &&
      attempt.status === 400 &&
      /failed to validate json|json_validate_failed|json mode/i.test(attempt.data?.error?.message || '')
    ) {
      console.warn('LLMService: Retrying without strict response_format json_object.');
      attempt = await doFetch(false);
    }

    if (!attempt.ok) {
      throw new Error(attempt.data?.error?.message || `API Error: ${attempt.statusText} (${attempt.status})`);
    }

    const rawContent = attempt.data?.choices?.[0]?.message?.content || '';
    if (!rawContent) {
      throw new Error('Received empty response from the language model.');
    }
    return rawContent;
  }

  /**
   * Completes a chat request via the Groq API.
   */
  public async getAnswer(
    apiKey: string,
    systemPrompt: string,
    history: Message[],
    question: string,
    options: { model?: string; temperature?: number; maxTokens?: number } = {}
  ): Promise<LLMResponse> {
    if (!apiKey) {
      throw new Error('Groq API Key is not set.');
    }

    const messages = [
      { role: 'system', content: systemPrompt },
      ...history,
      { role: 'user', content: `Interview question: ${question}` },
    ];

    try {
      const rawContent = await this.requestChat(apiKey, messages, {
        ...options,
        temperature: options.temperature ?? 0.6,
        maxTokens: options.maxTokens ?? 1000,
        jsonMode: true,
      });

      const parsed = extractJsonObject(rawContent);
      if (parsed && Array.isArray(parsed.bullets)) {
        return {
          bullets: parsed.bullets.map((b: any) => String(b)).filter((b: string) => b.trim().length > 0),
          diagram: parsed.diagram || null,
        };
      }

      const fallbackBullets = rawContent
        .split('\n')
        .map((line: string) => line.replace(/^[\-\*\d\.\s]+/, '').trim())
        .filter((line: string) => line.length > 15)
        .slice(0, 6);

      return {
        bullets: fallbackBullets.length ? fallbackBullets : [rawContent.trim()],
        diagram: null,
      };
    } catch (error: any) {
      console.error('LLMService Error:', error);
      throw new Error(error.message || 'Failed to complete request via Groq LLM API.');
    }
  }

  /**
   * Generates real-time structured conversation intelligence (S3 Live Copilot).
   */
  public async analyzeConversation(
    apiKey: string,
    systemPrompt: string,
    transcriptText: string,
    mode: string,
    extraContext: string,
    options: { model?: string; temperature?: number; maxTokens?: number } = {}
  ): Promise<IntelligenceSnapshot> {
    if (!apiKey) {
      throw new Error('Groq API Key is not set.');
    }

    const userContent = [
      extraContext ? `BUSINESS / USER CONTEXT:\n${extraContext}` : '',
      `LIVE CONVERSATION TRANSCRIPT:\n${transcriptText}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const rawContent = await this.requestChat(
      apiKey,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
      {
        model: options.model,
        temperature: options.temperature ?? 0.3,
        maxTokens: options.maxTokens ?? 700,
        jsonMode: true,
      }
    );

    return parseIntelligenceSnapshot(rawContent, mode);
  }

  /**
   * Fetches active chat models available on Groq API (excluding TTS/audio/guard models).
   */
  public async getAvailableModels(apiKey: string): Promise<string[]> {
    if (!apiKey) return [];
    try {
      const res = await fetch('https://api.groq.com/openai/v1/models', {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
      });
      if (!res.ok) return [];
      const data: any = await res.json();
      if (data && Array.isArray(data.data)) {
        return filterChatModels(data.data);
      }
      return [];
    } catch (err) {
      console.error('LLMService: Failed to fetch models', err);
      return [];
    }
  }
}

export function parseIntelligenceSnapshot(raw: string, mode: string): IntelligenceSnapshot {
  const parsed = extractJsonObject(raw);
  const toList = (val: any): string[] =>
    Array.isArray(val) ? val.map((x) => String(x).trim()).filter(Boolean) : [];

  const toChecklist = (val: any): ChecklistItem[] => {
    if (!Array.isArray(val)) return [];
    return val
      .map((item) => ({
        label: String(item?.label || '').trim(),
        done: Boolean(item?.done),
        value: item?.value ? String(item.value).trim() : '',
      }))
      .filter((item) => item.label.length > 0);
  };

  if (parsed) {
    return {
      mode,
      summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
      extractedFacts: toList(parsed.extractedFacts),
      checklist: toChecklist(parsed.checklist),
      intentAndTone: typeof parsed.intentAndTone === 'string' ? parsed.intentAndTone.trim() : '',
      objections: toList(parsed.objections),
      missingInfo: toList(parsed.missingInfo),
      nextBestQuestion: typeof parsed.nextBestQuestion === 'string' ? parsed.nextBestQuestion.trim() : '',
      suggestedResponse: typeof parsed.suggestedResponse === 'string' ? parsed.suggestedResponse.trim() : '',
    };
  }

  return {
    mode,
    summary: raw.trim().slice(0, 280),
    extractedFacts: [],
    checklist: [],
    intentAndTone: '',
    objections: [],
    missingInfo: [],
    nextBestQuestion: '',
    suggestedResponse: raw.trim(),
  };
}
