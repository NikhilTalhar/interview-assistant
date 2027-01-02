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
  kbAddDoc: (input: { title: string; source?: string; content: string; tags?: string[] }) => Promise<{ ok: boolean; doc: any }>;
  kbListDocs: () => Promise<{ ok: boolean; docs: any[] }>;
  kbDeleteDoc: (id: string) => Promise<{ ok: boolean }>;
  kbImportFile: () => Promise<{ ok: boolean; canceled?: boolean; doc?: any }>;
  kbAddBattlecard: (input: { trigger: string; response: string; proofPoint?: string }) => Promise<{ ok: boolean; battlecard: any }>;
  kbListBattlecards: () => Promise<{ ok: boolean; battlecards: any[] }>;
  kbDeleteBattlecard: (id: string) => Promise<{ ok: boolean }>;
  memoryGetProfile: () => Promise<{ ok: boolean; profile: any }>;
  memoryUpdateProfile: (updates: Record<string, string>) => Promise<{ ok: boolean; profile: any }>;
  memoryAddFact: (input: { fact: string; category?: string }) => Promise<{ ok: boolean; fact: any }>;
  memoryListFacts: (query?: string) => Promise<{ ok: boolean; facts: any[] }>;
  memoryDeleteFact: (id: string) => Promise<{ ok: boolean }>;
  actionsPropose: (input: { tier: 0 | 1 | 2; kind: string; title: string; preview: string; payload: Record<string, any> }) => Promise<{ ok: boolean; action: any }>;
  actionsList: () => Promise<{ ok: boolean; actions: any[] }>;
  actionsApproveExecute: (id: string) => Promise<{ ok: boolean; action?: any; error?: string }>;
  actionsReject: (id: string) => Promise<{ ok: boolean; action?: any }>;
  webResearch: (payload: { url: string; question: string; apiKey: string; model?: string }) => Promise<{
    ok: boolean;
    url?: string;
    title?: string;
    fetchedAt?: string;
    snippets?: string[];
    verified?: boolean;
    answer?: string;
    error?: string;
  }>;
  runAgentTask: (payload: { apiKey: string; prompt: string; model?: string }) => Promise<{
    ok: boolean;
    job?: any;
    error?: string;
  }>;
  listBackgroundJobs: () => Promise<{
    ok: boolean;
    jobs: any[];
    activeSessionId: string;
    summary: { running: number; readyInActiveSession: number; readyInOtherSessions: number };
  }>;
  setCrmDealCard: (input: {
    company?: string;
    contact?: string;
    stage?: string;
    budget?: string;
    painPoints?: string;
    notes?: string;
  }) => Promise<{ ok: boolean; dealCard: string }>;
  mcpList: () => Promise<{ ok: boolean; servers: any[]; registeredTools: string[] }>;
  mcpConnect: (input: { name: string; url: string; authHeader?: string }) => Promise<{
    ok: boolean;
    server?: any;
    registeredTools?: string[];
    error?: string;
  }>;
  mcpDisconnect: (id: string) => Promise<{ ok: boolean }>;
  mcpDelete: (id: string) => Promise<{ ok: boolean }>;
  onJobsUpdated: (callback: (payload: any) => void) => () => void;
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
  kbAddDoc: (input) => ipcRenderer.invoke('kb:add-doc', input),
  kbListDocs: () => ipcRenderer.invoke('kb:list-docs'),
  kbDeleteDoc: (id) => ipcRenderer.invoke('kb:delete-doc', id),
  kbImportFile: () => ipcRenderer.invoke('kb:import-file'),
  kbAddBattlecard: (input) => ipcRenderer.invoke('kb:add-battlecard', input),
  kbListBattlecards: () => ipcRenderer.invoke('kb:list-battlecards'),
  kbDeleteBattlecard: (id) => ipcRenderer.invoke('kb:delete-battlecard', id),
  memoryGetProfile: () => ipcRenderer.invoke('memory:get-profile'),
  memoryUpdateProfile: (updates) => ipcRenderer.invoke('memory:update-profile', updates),
  memoryAddFact: (input) => ipcRenderer.invoke('memory:add-fact', input),
  memoryListFacts: (query) => ipcRenderer.invoke('memory:list-facts', query),
  memoryDeleteFact: (id) => ipcRenderer.invoke('memory:delete-fact', id),
  actionsPropose: (input) => ipcRenderer.invoke('actions:propose', input),
  actionsList: () => ipcRenderer.invoke('actions:list'),
  actionsApproveExecute: (id) => ipcRenderer.invoke('actions:approve-execute', id),
  actionsReject: (id) => ipcRenderer.invoke('actions:reject', id),
  webResearch: (payload) => ipcRenderer.invoke('web:research', payload),
  runAgentTask: (payload) => ipcRenderer.invoke('agent:run', payload),
  listBackgroundJobs: () => ipcRenderer.invoke('jobs:list'),
  setCrmDealCard: (input) => ipcRenderer.invoke('crm:set-deal-card', input),
  mcpList: () => ipcRenderer.invoke('mcp:list'),
  mcpConnect: (input) => ipcRenderer.invoke('mcp:connect', input),
  mcpDisconnect: (id) => ipcRenderer.invoke('mcp:disconnect', id),
  mcpDelete: (id) => ipcRenderer.invoke('mcp:delete', id),
  onJobsUpdated: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: any) => {
      callback(payload);
    };
    ipcRenderer.on('jobs:updated', listener);
    return () => ipcRenderer.removeListener('jobs:updated', listener);
  },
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
