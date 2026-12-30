import fetch from 'node-fetch';
import { Message } from '../core/InterviewSession';

export interface LLMResponse {
  bullets: string[];
  diagram?: string | null;
}

export class LLMService {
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

    const model = options.model || 'llama-3.3-70b-versatile';
    const temperature = options.temperature ?? 0.6;
    const maxTokens = options.maxTokens ?? 1000;

    const messages = [
      { role: 'system', content: systemPrompt },
      ...history,
      { role: 'user', content: `Interview question: ${question}` }
    ];

    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          messages,
          temperature,
          max_tokens: maxTokens,
          response_format: { type: 'json_object' }
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error?.message || `API Error: ${res.statusText} (${res.status})`);
      }

      const responseBody: any = await res.json();
      const rawContent = responseBody?.choices?.[0]?.message?.content || '';

      if (!rawContent) {
        throw new Error('Received empty response from the language model.');
      }

      try {
        const parsed = JSON.parse(rawContent);
        return {
          bullets: parsed.bullets || [],
          diagram: parsed.diagram || null
        };
      } catch (parseErr) {
        // Fallback if the response is not valid JSON despite json_object mode
        console.warn('LLMService: Failed to parse JSON response. Falling back to line separation.', parseErr);
        const fallbackBullets = rawContent
          .split('\n')
          .map((line: string) => line.replace(/^[\-\*\d\.\s]+/, '').trim())
          .filter((line: string) => line.length > 15)
          .slice(0, 5);

        return {
          bullets: fallbackBullets,
          diagram: null
        };
      }
    } catch (error: any) {
      console.error('LLMService Error:', error);
      throw new Error(error.message || 'Failed to complete request via Groq LLM API.');
    }
  }

  /**
   * Fetches active chat models available on Groq API for the given API key.
   */
  public async getAvailableModels(apiKey: string): Promise<string[]> {
    if (!apiKey) return [];
    try {
      const res = await fetch('https://api.groq.com/openai/v1/models', {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        }
      });
      if (!res.ok) return [];
      const data: any = await res.json();
      if (data && Array.isArray(data.data)) {
        return data.data
          .filter((m: any) => m.active !== false && !m.id.toLowerCase().includes('whisper'))
          .map((m: any) => m.id)
          .sort();
      }
      return [];
    } catch (err) {
      console.error('LLMService: Failed to fetch models', err);
      return [];
    }
  }
}
