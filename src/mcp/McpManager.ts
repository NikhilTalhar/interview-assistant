import fetch from 'node-fetch';
import * as fs from 'fs';
import * as path from 'path';
import { ToolRegistry, ToolParameterSchema } from '../core/ToolRegistry';

export interface McpServerConfig {
  id: string;
  name: string;
  url: string;
  authHeader?: string;
  enabled: boolean;
  tools: Array<{ name: string; description: string }>;
  lastSyncedAt?: number;
  lastError?: string | null;
}

interface RawMcpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, any>;
}

function sanitizeSlug(input: string): string {
  return (input || 'server')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18) || 'server';
}

export function buildMcpToolName(serverName: string, toolName: string): string {
  const s = sanitizeSlug(serverName);
  const t = (toolName || 'tool').replace(/[^a-zA-Z0-9_-]+/g, '_');
  return `mcp_${s}__${t}`.slice(0, 64);
}

export function parseJsonRpcResponse(rawText: string): any {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    throw new Error('Empty MCP response.');
  }

  // Handle standard JSON response
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return JSON.parse(trimmed);
  }

  // Handle Streamable-HTTP / SSE `data: {...}` lines
  const lines = trimmed.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (line.startsWith('data:')) {
      const payload = line.slice(5).trim();
      if (payload && payload !== '[DONE]') {
        return JSON.parse(payload);
      }
    }
  }

  throw new Error('Unsupported MCP response format.');
}

function normalizeSchema(inputSchema?: Record<string, any>): ToolParameterSchema {
  if (
    inputSchema &&
    inputSchema.type === 'object' &&
    inputSchema.properties &&
    typeof inputSchema.properties === 'object'
  ) {
    return {
      type: 'object',
      properties: inputSchema.properties,
      required: Array.isArray(inputSchema.required) ? inputSchema.required : undefined,
    };
  }
  return {
    type: 'object',
    properties: {
      input: { type: 'string', description: 'JSON or text input for the tool' },
    },
  };
}

/**
 * Tool-agnostic MCP HTTP/JSON-RPC 2.0 Client & Registry Bridge (R3.3).
 * Works with any standard MCP server (Jira, Teams, Slack, HubSpot, Notion, custom internal APIs).
 */
export class McpManager {
  private readonly filePath: string;
  private readonly registry: ToolRegistry;
  private servers: McpServerConfig[] = [];
  private rpcSeq = 0;

  constructor(filePath: string, registry: ToolRegistry) {
    this.filePath = filePath;
    this.registry = registry;
    this.load();
  }

  public listServers(): McpServerConfig[] {
    return this.servers.map((s) => ({
      ...s,
      // Never leak auth secrets back to UI — only indicate presence
      authHeader: s.authHeader ? '••••••••' : '',
    }));
  }

  public async connectServer(input: {
    name: string;
    url: string;
    authHeader?: string;
  }): Promise<McpServerConfig> {
    const url = (input.url || '').trim();
    if (!/^https?:\/\//i.test(url)) {
      throw new Error('MCP URL must start with http:// or https://');
    }

    const name = (input.name || new URL(url).hostname).trim();
    const id = `mcp_${sanitizeSlug(name)}_${Date.now()}`;
    const existing = this.servers.find((s) => s.url === url);

    const server: McpServerConfig = existing
      ? {
          ...existing,
          name,
          authHeader: input.authHeader !== undefined ? input.authHeader.trim() : existing.authHeader,
          enabled: true,
          lastError: null,
        }
      : {
          id,
          name,
          url,
          authHeader: (input.authHeader || '').trim(),
          enabled: true,
          tools: [],
          lastError: null,
        };

    if (!existing) {
      this.servers.unshift(server);
    }

    await this.syncServerTools(server);
    this.persist();
    return {
      ...server,
      authHeader: server.authHeader ? '••••••••' : '',
    };
  }

  public async syncEnabledServers(): Promise<void> {
    for (const s of this.servers) {
      if (s.enabled) {
        try {
          await this.syncServerTools(s);
        } catch (err: any) {
          s.lastError = err?.message || String(err);
        }
      }
    }
    this.persist();
  }

  public disconnectServer(id: string): boolean {
    const server = this.servers.find((s) => s.id === id);
    if (!server) return false;
    server.enabled = false;
    this.registry.unregisterByPrefix(`mcp_${sanitizeSlug(server.name)}__`);
    this.persist();
    return true;
  }

  public deleteServer(id: string): boolean {
    const server = this.servers.find((s) => s.id === id);
    if (!server) return false;
    this.registry.unregisterByPrefix(`mcp_${sanitizeSlug(server.name)}__`);
    this.servers = this.servers.filter((s) => s.id !== id);
    this.persist();
    return true;
  }

  private async syncServerTools(server: McpServerConfig): Promise<void> {
    const prefix = `mcp_${sanitizeSlug(server.name)}__`;
    this.registry.unregisterByPrefix(prefix);

    // 1. MCP initialize handshake
    await this.rpcCall(server, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'interview-assistant', version: '5.1.0' },
    });

    // 2. Discover tools dynamically (tools/list)
    const listResult = await this.rpcCall(server, 'tools/list', {});
    const rawTools: RawMcpTool[] = Array.isArray(listResult?.tools) ? listResult.tools : [];

    server.tools = rawTools.map((t) => ({
      name: buildMcpToolName(server.name, t.name),
      description: t.description || `MCP tool ${t.name} from ${server.name}`,
    }));
    server.lastSyncedAt = Date.now();
    server.lastError = null;

    // 3. Register each discovered tool into the unified ToolRegistry
    for (const rawTool of rawTools) {
      const namespaced = buildMcpToolName(server.name, rawTool.name);
      this.registry.register({
        name: namespaced,
        description: `[${server.name}] ${rawTool.description || rawTool.name}`,
        parameters: normalizeSchema(rawTool.inputSchema),
        execute: async (args) => {
          const callRes = await this.rpcCall(server, 'tools/call', {
            name: rawTool.name,
            arguments: args || {},
          });
          if (callRes?.content && Array.isArray(callRes.content)) {
            return callRes.content
              .map((c: any) => (typeof c.text === 'string' ? c.text : JSON.stringify(c)))
              .join('\n');
          }
          return JSON.stringify(callRes);
        },
      });
    }
  }

  private async rpcCall(
    server: McpServerConfig,
    method: string,
    params: Record<string, any>
  ): Promise<any> {
    this.rpcSeq += 1;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json, text/event-stream',
    };
    if (server.authHeader) {
      headers['Authorization'] = server.authHeader.includes(' ')
        ? server.authHeader
        : `Bearer ${server.authHeader}`;
    }

    const res = await fetch(server.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: this.rpcSeq,
        method,
        params,
      }),
    });

    const rawText = await res.text();
    if (!res.ok) {
      throw new Error(`MCP HTTP ${res.status}: ${rawText.slice(0, 160)}`);
    }

    const parsed = parseJsonRpcResponse(rawText);
    if (parsed?.error) {
      throw new Error(parsed.error.message || `MCP RPC error (${parsed.error.code})`);
    }
    return parsed?.result ?? parsed;
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf-8'));
      if (Array.isArray(raw)) {
        this.servers = raw;
      }
    } catch (err) {
      console.warn('McpManager: Failed to load saved MCP servers.', err);
      this.servers = [];
    }
  }

  private persist(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.servers, null, 2), 'utf-8');
    fs.renameSync(tmp, this.filePath);
  }
}
