import { contextBridge, ipcRenderer } from 'electron';

export interface PrivacyStatusPayload {
  enabled: boolean;
  supported: boolean;
  appliedCount: number;
  warning: string | null;
}

export type SpeakerSourcePayload = 'you' | 'other';

export interface TranscriptEntryPayload {
  id: string;
  source: SpeakerSourcePayload;
  text: string;
  timestamp: number;
  durationMs: number;
}

export interface ChecklistItemPayload {
  label: string;
  done: boolean;
  value?: string;
}

export interface IntelligenceSnapshotPayload {
  mode: string;
  summary: string;
  extractedFacts: string[];
  checklist?: ChecklistItemPayload[];
  intentAndTone: string;
  objections: string[];
  missingInfo: string[];
  nextBestQuestion: string;
  suggestedResponse: string;
}

export interface ActionItemPayload {
  task: string;
  owner: string;
  due: string;
}

export interface MeetingWrapUpPayload {
  title: string;
  executiveSummary: string;
  keyPoints: string[];
  actionItems: ActionItemPayload[];
  commitments: string[];
  followUpEmail: { subject: string; body: string };
}

export interface SavedSessionPayload {
  id: string;
  createdAt: number;
  updatedAt: number;
  mode: string;
  title: string;
  transcript: TranscriptEntryPayload[];
  wrapUp: MeetingWrapUpPayload | null;
}

export interface AssistantAPI {
  resize: (height: number) => void;
  close: () => void;
  openExternal: (url: string) => Promise<{ ok: boolean; error?: string }>;
  updateSession: (data: {
    apiKey?: string;
    role?: string;
    model?: string;
    contextText?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  saveAudio: (arrayBuffer: ArrayBuffer) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
  transcribeAudio: (payload: {
    filePath: string;
    apiKey: string;
  }) => Promise<{ ok: boolean; text?: string; error?: string }>;
  getDesktopAudioSource: () => Promise<{ ok: boolean; id?: string; name?: string; error?: string }>;
  ingestLiveAudioChunk: (payload: {
    arrayBuffer: ArrayBuffer;
    apiKey: string;
    source: SpeakerSourcePayload;
    timestamp: number;
    durationMs?: number;
    rms?: number;
  }) => Promise<{
    ok: boolean;
    entry: TranscriptEntryPayload | null;
    merged?: boolean;
    recommendedWaitMs?: number;
    filtered?: boolean;
    rateLimited?: boolean;
    retryAfterMs?: number;
    error?: string;
  }>;
  analyzeLiveConversation: (payload: {
    apiKey: string;
    mode: string;
    model?: string;
    contextText?: string;
    transcriptOverride?: string;
  }) => Promise<{ ok: boolean; snapshot?: IntelligenceSnapshotPayload; error?: string }>;
  getTranscript: () => Promise<{ ok: boolean; entries: TranscriptEntryPayload[] }>;
  clearTranscript: () => Promise<{ ok: boolean }>;
  getAnswer: (payload: {
    question: string;
    apiKey: string;
    role: string;
    model?: string;
    contextText: string;
  }) => Promise<{ ok: boolean; bullets?: string[]; diagram?: string | null; error?: string }>;
  getModels: (payload: {
    apiKey: string;
  }) => Promise<{ ok: boolean; models: string[]; error?: string }>;
  summarizeAndSaveSession: (payload: {
    apiKey: string;
    mode: string;
    model?: string;
    contextText?: string;
  }) => Promise<{ ok: boolean; session?: SavedSessionPayload; error?: string }>;
  listSessions: (query?: string) => Promise<{ ok: boolean; sessions: SavedSessionPayload[] }>;
  getSession: (id: string) => Promise<{ ok: boolean; session: SavedSessionPayload | null }>;
  deleteSession: (id: string) => Promise<{ ok: boolean }>;
  exportSessionMarkdown: (id: string) => Promise<{ ok: boolean; markdown?: string; error?: string }>;
  clearSession: () => Promise<{ ok: boolean }>;
  getPrivacyStatus: () => Promise<PrivacyStatusPayload>;
  setPrivacyEnabled: (enabled: boolean) => Promise<PrivacyStatusPayload>;
  togglePrivacy: () => Promise<PrivacyStatusPayload>;
  onPrivacyChanged: (callback: (status: PrivacyStatusPayload) => void) => () => void;
}

const api: AssistantAPI = {
  resize: (height) => ipcRenderer.send('resize', height),
  close: () => ipcRenderer.send('close'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  updateSession: (data) => ipcRenderer.invoke('update-session', data),
  saveAudio: (arrayBuffer) => ipcRenderer.invoke('save-audio', { arrayBuffer }),
  transcribeAudio: (payload) => ipcRenderer.invoke('transcribe-audio', payload),
  getDesktopAudioSource: () => ipcRenderer.invoke('audio:get-desktop-source'),
  ingestLiveAudioChunk: (payload) => ipcRenderer.invoke('transcript:ingest-chunk', payload),
  analyzeLiveConversation: (payload) => ipcRenderer.invoke('intelligence:analyze', payload),
  getTranscript: () => ipcRenderer.invoke('transcript:get'),
  clearTranscript: () => ipcRenderer.invoke('transcript:clear'),
  getAnswer: (payload) => ipcRenderer.invoke('get-answer', payload),
  getModels: (payload) => ipcRenderer.invoke('get-models', payload),
  summarizeAndSaveSession: (payload) => ipcRenderer.invoke('sessions:summarize-and-save', payload),
  listSessions: (query) => ipcRenderer.invoke('sessions:list', query),
  getSession: (id) => ipcRenderer.invoke('sessions:get', id),
  deleteSession: (id) => ipcRenderer.invoke('sessions:delete', id),
  exportSessionMarkdown: (id) => ipcRenderer.invoke('sessions:export-markdown', id),
  clearSession: () => ipcRenderer.invoke('clear-session'),
  getPrivacyStatus: () => ipcRenderer.invoke('privacy:get-status'),
  setPrivacyEnabled: (enabled) => ipcRenderer.invoke('privacy:set-enabled', enabled),
  togglePrivacy: () => ipcRenderer.invoke('privacy:toggle'),
  onPrivacyChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: PrivacyStatusPayload) => {
      callback(status);
    };
    ipcRenderer.on('privacy:changed', listener);
    return () => ipcRenderer.removeListener('privacy:changed', listener);
  },
};

contextBridge.exposeInMainWorld('assistantAPI', api);
