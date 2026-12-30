export interface ProtectableWindow {
  setContentProtection(enable: boolean): void;
  isDestroyed?: () => boolean;
  once?: (event: 'closed', listener: () => void) => void;
}

export interface PrivacyStatus {
  enabled: boolean;
  supported: boolean;
  appliedCount: number;
  warning: string | null;
}

const SUPPORTED_PLATFORMS = new Set<NodeJS.Platform>(['win32', 'darwin']);

/**
 * Manages screen-capture exclusion (`setContentProtection`) across all
 * application windows. Defaults to ON per product privacy requirements.
 */
export class PrivacyManager {
  private enabled: boolean;
  private readonly platform: NodeJS.Platform;
  private readonly windows = new Set<ProtectableWindow>();
  private lastError: string | null = null;

  constructor(options: { defaultEnabled?: boolean; platform?: NodeJS.Platform } = {}) {
    this.enabled = options.defaultEnabled ?? true;
    this.platform = options.platform ?? process.platform;
  }

  public isSupported(): boolean {
    return SUPPORTED_PLATFORMS.has(this.platform);
  }

  public registerWindow(win: ProtectableWindow): PrivacyStatus {
    this.windows.add(win);
    if (typeof win.once === 'function') {
      win.once('closed', () => {
        this.windows.delete(win);
      });
    }
    this.applyToWindow(win);
    return this.getStatus();
  }

  public setEnabled(enabled: boolean): PrivacyStatus {
    this.enabled = enabled;
    this.lastError = null;
    this.reapplyAll();
    return this.getStatus();
  }

  public toggle(): PrivacyStatus {
    return this.setEnabled(!this.enabled);
  }

  public getStatus(): PrivacyStatus {
    this.pruneDestroyed();
    const supported = this.isSupported();
    let warning: string | null = null;

    if (!supported) {
      warning = `Screen-share privacy is not supported on platform "${this.platform}".`;
    } else if (this.lastError) {
      warning = this.lastError;
    }

    return {
      enabled: this.enabled,
      supported,
      appliedCount: this.windows.size,
      warning,
    };
  }

  private pruneDestroyed(): void {
    for (const win of this.windows) {
      if (typeof win.isDestroyed === 'function' && win.isDestroyed()) {
        this.windows.delete(win);
      }
    }
  }

  private reapplyAll(): void {
    this.pruneDestroyed();
    for (const win of this.windows) {
      this.applyToWindow(win);
    }
  }

  private applyToWindow(win: ProtectableWindow): void {
    if (typeof win.isDestroyed === 'function' && win.isDestroyed()) {
      this.windows.delete(win);
      return;
    }

    if (!this.isSupported()) {
      return;
    }

    try {
      win.setContentProtection(this.enabled);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = `Failed to apply screen-share privacy: ${msg}`;
    }
  }
}

/**
 * Validates external URLs opened from the renderer process.
 * Allows only https:// and http:// schemes.
 */
export function isSafeExternalUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
