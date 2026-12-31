import type { ProviderName } from '../../types/enums.js';
import { getEnv } from '../../config/env.js';

export type KeyValidationStatus = 'unverified' | 'valid' | 'invalid';

export interface StoredKeyEntry {
  secret: string;
  validationStatus: KeyValidationStatus;
  updatedAt: Date;
  expiresAt: Date;
}

export interface KeyPresenceView {
  provider: ProviderName;
  present: boolean;
  validationStatus: KeyValidationStatus | null;
  updatedAt: string | null;
  source: 'env' | 'session' | null;
  locked: boolean;
}

/**
 * Single-instance ephemeral in-memory vault.
 * Keys and connector tokens are NEVER persisted to MongoDB, logged, or returned.
 */
class EphemeralVault {
  private readonly providerKeys = new Map<string, StoredKeyEntry>();
  private readonly connectorTokens = new Map<string, StoredKeyEntry>();
  private envKeyStatus = new Map<ProviderName, KeyValidationStatus>();

  private providerMapKey(sessionHash: string, provider: ProviderName): string {
    return `${sessionHash}:provider:${provider}`;
  }

  private connectorMapKey(sessionHash: string, assistantId: string): string {
    return `${sessionHash}:connector:${assistantId}`;
  }

  private isExpired(entry: StoredKeyEntry): boolean {
    return entry.expiresAt.getTime() <= Date.now();
  }

  setProviderKey(
    sessionHash: string,
    provider: ProviderName,
    secret: string,
    expiresAt: Date,
    validationStatus: KeyValidationStatus = 'unverified'
  ): void {
    const key = this.providerMapKey(sessionHash, provider);
    this.providerKeys.set(key, {
      secret,
      validationStatus,
      updatedAt: new Date(),
      expiresAt,
    });
  }

  isEnvLocked(provider: ProviderName): boolean {
    if (provider !== 'groq') return false;
    try {
      return Boolean(getEnv().GROQ_API_KEY);
    } catch {
      return false;
    }
  }

  getProviderKey(sessionHash: string, provider: ProviderName): string | null {
    if (provider === 'groq') {
      try {
        const envKey = getEnv().GROQ_API_KEY;
        if (envKey) return envKey;
      } catch {
        // ignore if env not initialized
      }
    }
    const key = this.providerMapKey(sessionHash, provider);
    const entry = this.providerKeys.get(key);
    if (!entry) return null;
    if (this.isExpired(entry)) {
      this.providerKeys.delete(key);
      return null;
    }
    return entry.secret;
  }

  markProviderKeyStatus(
    sessionHash: string,
    provider: ProviderName,
    status: KeyValidationStatus
  ): void {
    if (this.isEnvLocked(provider)) {
      this.envKeyStatus.set(provider, status);
      return;
    }
    const key = this.providerMapKey(sessionHash, provider);
    const entry = this.providerKeys.get(key);
    if (!entry) return;
    entry.validationStatus = status;
    entry.updatedAt = new Date();
  }

  listProviderKeys(sessionHash: string): KeyPresenceView[] {
    const providers: ProviderName[] = ['gemini', 'groq', 'openrouter'];
    return providers.map((provider) => {
      if (this.isEnvLocked(provider)) {
        return {
          provider,
          present: true,
          validationStatus: this.envKeyStatus.get(provider) ?? 'unverified',
          updatedAt: null,
          source: 'env',
          locked: true,
        };
      }
      const key = this.providerMapKey(sessionHash, provider);
      const entry = this.providerKeys.get(key);
      if (!entry || this.isExpired(entry)) {
        if (entry) this.providerKeys.delete(key);
        return {
          provider,
          present: false,
          validationStatus: null,
          updatedAt: null,
          source: null,
          locked: false,
        };
      }
      return {
        provider,
        present: true,
        validationStatus: entry.validationStatus,
        updatedAt: entry.updatedAt.toISOString(),
        source: 'session',
        locked: false,
      };
    });
  }

  deleteProviderKeys(sessionHash: string, providers?: ProviderName[]): void {
    const targets: ProviderName[] =
      providers && providers.length > 0 ? providers : ['gemini', 'groq', 'openrouter'];
    for (const provider of targets) {
      this.providerKeys.delete(this.providerMapKey(sessionHash, provider));
    }
  }

  setConnectorToken(
    sessionHash: string,
    assistantId: string,
    token: string,
    expiresAt: Date,
    validationStatus: KeyValidationStatus = 'unverified'
  ): void {
    this.connectorTokens.set(this.connectorMapKey(sessionHash, assistantId), {
      secret: token,
      validationStatus,
      updatedAt: new Date(),
      expiresAt,
    });
  }

  getConnectorToken(sessionHash: string, assistantId: string): string | null {
    const key = this.connectorMapKey(sessionHash, assistantId);
    const entry = this.connectorTokens.get(key);
    if (!entry) return null;
    if (this.isExpired(entry)) {
      this.connectorTokens.delete(key);
      return null;
    }
    return entry.secret;
  }

  markConnectorTokenStatus(
    sessionHash: string,
    assistantId: string,
    status: KeyValidationStatus
  ): void {
    const key = this.connectorMapKey(sessionHash, assistantId);
    const entry = this.connectorTokens.get(key);
    if (!entry) return;
    entry.validationStatus = status;
    entry.updatedAt = new Date();
  }

  deleteConnectorToken(sessionHash: string, assistantId: string): void {
    this.connectorTokens.delete(this.connectorMapKey(sessionHash, assistantId));
  }

  wipeSession(sessionHash: string): void {
    const prefix = `${sessionHash}:`;
    for (const key of this.providerKeys.keys()) {
      if (key.startsWith(prefix)) this.providerKeys.delete(key);
    }
    for (const key of this.connectorTokens.keys()) {
      if (key.startsWith(prefix)) this.connectorTokens.delete(key);
    }
  }

  clearAll(): void {
    this.providerKeys.clear();
    this.connectorTokens.clear();
  }

  sweepExpired(): void {
    const now = Date.now();
    for (const [k, v] of this.providerKeys.entries()) {
      if (v.expiresAt.getTime() <= now) this.providerKeys.delete(k);
    }
    for (const [k, v] of this.connectorTokens.entries()) {
      if (v.expiresAt.getTime() <= now) this.connectorTokens.delete(k);
    }
  }
}

export const vaultService = new EphemeralVault();
