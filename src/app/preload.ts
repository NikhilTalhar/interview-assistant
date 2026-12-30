import { contextBridge, ipcRenderer } from 'electron';

export interface PrivacyStatusPayload {
  enabled: boolean;
  supported: boolean;
  appliedCount: number;
  warning: string | null;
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
  getAnswer: (payload) => ipcRenderer.invoke('get-answer', payload),
  getModels: (payload) => ipcRenderer.invoke('get-models', payload),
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
