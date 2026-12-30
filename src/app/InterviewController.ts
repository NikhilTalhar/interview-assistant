import { ipcMain } from 'electron';
import { InterviewSession } from '../core/InterviewSession';
import { ContextManager } from '../core/ContextManager';
import { PromptBuilder } from '../core/PromptBuilder';
import { LLMService } from '../services/LLMService';
import { SpeechService } from '../services/SpeechService';

// Import providers
import { AudioProvider } from '../providers/AudioProvider';
import { ResumeProvider } from '../providers/ResumeProvider';
import { JDProvider } from '../providers/JDProvider';
import { OCRProvider } from '../providers/OCRProvider';
import { MemoryProvider } from '../providers/MemoryProvider';
import { CompanyProvider } from '../providers/CompanyProvider';

export class InterviewController {
  private session: InterviewSession;
  private contextManager: ContextManager;
  private promptBuilder: PromptBuilder;
  private llmService: LLMService;
  private speechService: SpeechService;

  constructor() {
    this.session = new InterviewSession();
    this.contextManager = new ContextManager();
    this.promptBuilder = new PromptBuilder();
    this.llmService = new LLMService();
    this.speechService = new SpeechService();

    this.initProviders();
    this.registerIpcHandlers();
  }

  /**
   * Instantiate and register all context provider Brains
   */
  private initProviders(): void {
    this.contextManager.registerProvider(new AudioProvider());
    this.contextManager.registerProvider(new ResumeProvider());
    this.contextManager.registerProvider(new JDProvider());
    this.contextManager.registerProvider(new OCRProvider());
    this.contextManager.registerProvider(new MemoryProvider());
    this.contextManager.registerProvider(new CompanyProvider());
  }

  /**
   * Register IPC communication bridges for the Electron renderer
   */
  private registerIpcHandlers(): void {
    // 1. Update basic settings (key, role, model, target context)
    ipcMain.handle('update-session', (_event, data: { apiKey?: string; role?: string; model?: string; contextText?: string }) => {
      try {
        if (data.apiKey !== undefined) {
          this.session.updateSettings({ apiKey: data.apiKey });
        }
        if (data.role !== undefined) {
          this.session.updateSettings({ role: data.role });
        }
        if (data.model !== undefined) {
          this.session.updateSettings({ model: data.model });
        }
        if (data.contextText !== undefined) {
          // If the user pasted context, we parse it or set it as Job Description / Resume raw text.
          // For simplicity, we assign it as Job Description context.
          this.session.setJobDescription(data.contextText);
          
          // Optionally detect if it looks like a resume
          if (/skills|education|projects|experience|work history/i.test(data.contextText)) {
            // Stub parse resume
            this.session.setResume({
              skills: [],
              projects: [],
              experience: 3,
              summary: data.contextText.slice(0, 300),
              rawText: data.contextText
            });
          }
        }
        return { ok: true };
      } catch (err: any) {
        return { ok: false, error: err.message };
      }
    });

    // 2. Transcribe voice questions
    ipcMain.handle('transcribe-audio', async (_event, { filePath, apiKey }: { filePath: string; apiKey: string }) => {
      try {
        // Sync API key in session
        this.session.updateSettings({ apiKey });
        
        const text = await this.speechService.transcribe(filePath, apiKey);
        this.session.setAudioTranscript(text);
        
        return { ok: true, text };
      } catch (err: any) {
        return { ok: false, error: err.message };
      }
    });

    // 3. Process question and generate structured answer (Voice or Type)
    ipcMain.handle('get-answer', async (_event, { question, apiKey, role, model, contextText }: { question: string; apiKey: string; role: string; model?: string; contextText: string }) => {
      try {
        // Refresh session configs from UI state
        this.session.updateSettings({ apiKey, role, ...(model ? { model } : {}) });
        this.session.setCurrentQuestion(question);
        if (contextText) {
          this.session.setJobDescription(contextText);
        }

        // Run the orchestrator to aggregate all enabled Brain contexts
        const contexts = await this.contextManager.collect(this.session);

        // Engineer the ranked block-based prompt
        const finalPrompt = this.promptBuilder.build(this.session, contexts);

        // Get answers from Groq LLaMA model
        const llmResult = await this.llmService.getAnswer(
          this.session.settings.apiKey,
          finalPrompt,
          this.session.conversationHistory,
          question,
          {
            model: this.session.settings.model,
            temperature: this.session.settings.temperature,
            maxTokens: this.session.settings.maxTokens
          }
        );

        // Save turns in conversation state history (limits context drift)
        this.session.addMessage('user', question);
        this.session.addMessage('assistant', JSON.stringify({ bullets: llmResult.bullets, diagram: llmResult.diagram }));
        this.session.addAnswer(question, llmResult.bullets, llmResult.diagram);

        // Periodic summarization trigger (Memory Brain)
        // If history exceeds 8 turns, we compress the session memory
        if (this.session.conversationHistory.length > 8) {
          await this.summarizeSessionMemory();
        }

        return {
          ok: true,
          bullets: llmResult.bullets,
          diagram: llmResult.diagram
        };

      } catch (err: any) {
        console.error('InterviewController Error:', err);
        return { ok: false, error: err.message };
      }
    });

    // 4. Clear memory logs
    ipcMain.handle('clear-session', () => {
      this.session.clearHistory();
      return { ok: true };
    });

    // 5. Fetch available live models from Groq API
    ipcMain.handle('get-models', async (_event, { apiKey }: { apiKey: string }) => {
      try {
        const models = await this.llmService.getAvailableModels(apiKey);
        return { ok: true, models };
      } catch (err: any) {
        return { ok: false, error: err.message, models: [] };
      }
    });
  }

  /**
   * Summarize session conversation logs (Memory Brain)
   */
  private async summarizeSessionMemory(): Promise<void> {
    try {
      const apiKey = this.session.settings.apiKey;
      if (!apiKey) return;

      const summaryPrompt = `You are a memory compressor. Summarize the key facts, candidates' claims, and discussions in this interview session into a highly dense list of points. Keep it under 250 words.`;
      
      const history = this.session.conversationHistory;
      
      const compressionResult = await this.llmService.getAnswer(
        apiKey,
        summaryPrompt,
        [], // Empty history to avoid recursion
        `Summarize the following interview conversation history:\n${JSON.stringify(history)}`,
        { temperature: 0.2, maxTokens: 400 }
      );

      const summaryText = compressionResult.bullets.join(' ');

      // Re-initialize conversation history with the compressed summary as context
      this.session.conversationHistory = [
        { role: 'user', content: `[Session Memory Summary]: ${summaryText}` },
        { role: 'assistant', content: 'Understood. I will factor in the previous interview context.' }
      ];

      console.log('Session memory summarized successfully.');
    } catch (err) {
      console.error('Failed to summarize session memory:', err);
    }
  }
}
