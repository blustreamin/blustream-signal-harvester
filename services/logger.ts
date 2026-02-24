
import { LogEntry, LogLevel } from '../types';

export interface PersistenceResult {
  ok: boolean;
  collection: string;
  attempted: number;
  succeeded: number;
  failed: number;
  persistedAt: string;
  error?: string;
  testCase?: string;
  category?: string;
}

class LoggerService {
  private logs: LogEntry[] = [];
  private listeners: ((log: LogEntry) => void)[] = [];
  private lastRunResult: PersistenceResult | null = null;
  private resultListeners: ((result: PersistenceResult) => void)[] = [];

  log(level: LogLevel, message: string, details?: any) {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      details
    };
    this.logs.push(entry);
    this.listeners.forEach(l => l(entry));
    
    // Console mirroring for dev visibility
    if (level === 'ERROR') console.error(`[${level}] ${message}`, details);
    else console.log(`[${level}] ${message}`);
  }

  getLogs() { return this.logs; }
  clear() { 
    this.logs = []; 
    this.lastRunResult = null;
  }
  subscribe(fn: (log: LogEntry) => void) { this.listeners.push(fn); }

  setRunResult(result: PersistenceResult) {
    this.lastRunResult = result;
    this.resultListeners.forEach(l => l(result));
  }

  getRunResult() { return this.lastRunResult; }
  subscribeResult(fn: (result: PersistenceResult) => void) { this.resultListeners.push(fn); }
}

export const logger = new LoggerService();
