export interface ToolParameterSchema {
  type: 'object';
  properties: Record<string, { type: string; description: string; enum?: string[] }>;
  required?: string[];
}

export interface AgentToolDefinition {
  name: string;
  description: string;
  parameters: ToolParameterSchema;
  execute: (args: Record<string, any>) => Promise<string>;
}

export interface OpenAIToolSpec {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: ToolParameterSchema;
  };
}

/**
 * Pluggable tool registry for native LLM function calling (R3.1) and future MCP adapters (R3.3).
 */
export class ToolRegistry {
  private readonly tools = new Map<string, AgentToolDefinition>();

  public register(tool: AgentToolDefinition): void {
    this.tools.set(tool.name, tool);
  }

  public unregister(name: string): boolean {
    return this.tools.delete(name);
  }

  public unregisterByPrefix(prefix: string): number {
    let removed = 0;
    for (const key of Array.from(this.tools.keys())) {
      if (key.startsWith(prefix)) {
        this.tools.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  public has(name: string): boolean {
    return this.tools.has(name);
  }

  public listNames(): string[] {
    return Array.from(this.tools.keys());
  }

  public toOpenAITools(): OpenAIToolSpec[] {
    return Array.from(this.tools.values()).map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      },
    }));
  }

  public async execute(name: string, args: Record<string, any>): Promise<string> {
    const tool = this.tools.get(name);
    if (!tool) {
      throw new Error(`Unknown tool: "${name}"`);
    }
    return tool.execute(args || {});
  }
}

/**
 * Compresses verbose CRM deal/contact notes into a compact ~150-token Deal Card
 * to avoid inflating live-call LLM token costs (R3.3).
 */
export function compressDealCard(input: {
  company?: string;
  contact?: string;
  stage?: string;
  budget?: string;
  painPoints?: string;
  notes?: string;
}): string {
  const parts: string[] = [];
  if (input.company || input.contact) {
    parts.push(`Account: ${[input.contact, input.company].filter(Boolean).join(' @ ')}`);
  }
  if (input.stage) parts.push(`Stage: ${input.stage.trim()}`);
  if (input.budget) parts.push(`Budget: ${input.budget.trim()}`);
  if (input.painPoints) parts.push(`Pain Points: ${input.painPoints.trim().slice(0, 180)}`);
  if (input.notes) parts.push(`Key Note: ${input.notes.trim().slice(0, 220)}`);
  if (!parts.length) return '';
  return `PRE-CALL CRM DEAL CARD:\n${parts.join(' | ')}`;
}
