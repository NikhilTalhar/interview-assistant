import { ContextProvider, ContextResult } from './types';
import { InterviewSession } from './InterviewSession';

export class ContextManager {
  private providers: ContextProvider[] = [];

  /**
   * Register a new context provider plugin (Brain)
   */
  public registerProvider(provider: ContextProvider): void {
    this.providers.push(provider);
    // Sort providers by priority: highest priority first
    this.providers.sort((a, b) => b.priority - a.priority);
  }

  /**
   * Remove a provider by ID if needed
   */
  public unregisterProvider(id: string): void {
    this.providers = this.providers.filter(p => p.id !== id);
  }

  /**
   * Get all registered providers
   */
  public getProviders(): ContextProvider[] {
    return [...this.providers];
  }

  /**
   * Get a specific provider by ID
   */
  public getProvider(id: string): ContextProvider | undefined {
    return this.providers.find(p => p.id === id);
  }

  /**
   * Run all active/enabled context providers in priority order and collect results
   */
  public async collect(session: InterviewSession): Promise<ContextResult[]> {
    const results: ContextResult[] = [];
    
    for (const provider of this.providers) {
      if (provider.enabled) {
        try {
          const result = await provider.getContext(session);
          results.push(result);
        } catch (err) {
          console.error(`ContextManager: Provider "${provider.id}" failed:`, err);
        }
      }
    }
    
    return results;
  }
}
