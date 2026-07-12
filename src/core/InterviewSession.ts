export interface Message {
  role: 'user' | 'assistant';
  content: string;
}

export interface AnswerRecord {
  timestamp: number;
  question: string;
  bullets: string[];
  diagram?: string | null;
}

export interface ResumeData {
  skills: string[];
  projects: string[];
  experience: number;
  summary: string;
  rawText: string;
}

export interface CompanyData {
  name: string;
  principles: string[];
  culture: string[];
  recentNews: string[];
}

export interface SessionSettings {
  apiKey: string;
  role: string;
  model: string;
  temperature: number;
  maxTokens: number;
}

export class InterviewSession {
  // Core structured data states
  public resume: ResumeData | null = null;
  public jobDescription: string = '';
  public company: CompanyData | null = null;
  
  // Real-time feeds
  public conversationHistory: Message[] = [];
  public audioTranscript: string = '';
  public ocrSnapshot: string = '';
  
  // Running state
  public currentQuestion: string = '';
  public answerHistory: AnswerRecord[] = [];
  
  // App level settings
  public settings: SessionSettings;

  constructor(apiKey: string = '', role: string = 'software engineer') {
    this.settings = {
      apiKey,
      role,
      model: 'llama-3.3-70b-versatile',
      temperature: 0.6,
      maxTokens: 1000
    };
  }

  // State mutation APIs
  public updateSettings(updates: Partial<SessionSettings>): void {
    this.settings = { ...this.settings, ...updates };
  }

  public setResume(resume: ResumeData | null): void {
    this.resume = resume;
  }

  public setJobDescription(jd: string): void {
    this.jobDescription = jd;
  }

  public setCompany(company: CompanyData | null): void {
    this.company = company;
  }

  public addMessage(role: 'user' | 'assistant', content: string): void {
    this.conversationHistory.push({ role, content });
  }

  public setAudioTranscript(text: string): void {
    this.audioTranscript = text;
  }

  public setOcrSnapshot(text: string): void {
    this.ocrSnapshot = text;
  }

  public setCurrentQuestion(question: string): void {
    this.currentQuestion = question;
  }

  public addAnswer(question: string, bullets: string[], diagram: string | null = null): void {
    this.answerHistory.push({
      timestamp: Date.now(),
      question,
      bullets,
      diagram
    });
  }

  public clearHistory(): void {
    this.conversationHistory = [];
    this.answerHistory = [];
    this.audioTranscript = '';
    this.ocrSnapshot = '';
    this.currentQuestion = '';
  }
}
