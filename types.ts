
export enum WriteMode {
  LOCAL_ONLY = 'LOCAL_ONLY',
  FIRESTORE_STAGING = 'FIRESTORE_STAGING',
  FIRESTORE = 'FIRESTORE',
}

export enum ProviderType {
  GOOGLE_SERP = 'GOOGLE_SERP',
  REDDIT = 'REDDIT',
  QUORA = 'QUORA',
  INSTAGRAM = 'INSTAGRAM',
  AMAZON = 'AMAZON',
  FLIPKART = 'FLIPKART',
  TWITTER = 'TWITTER',
  YOUTUBE = 'YOUTUBE',
  UNKNOWN = 'UNKNOWN',
}

export const ALL_CATEGORIES = 'ALL_CATEGORIES';

export type EnrichmentStatus = 'OK' | 'FAILED' | 'ABORTED_QUOTA' | 'SKIPPED';

export interface Signal {
  id: string;
  url: string;
  title: string;
  snippet: string;
  source: string;
  platform: ProviderType;
  collectedAt: string;
  queryUsed: string;
  keywordsUsed?: string[];
  category: string;
  categoryId: string;
  categoryName: string;
  provenance?: string;
  confidence?: number;
  group?: string;
  signalType?: 'Content' | 'Conversation' | 'Transaction';
  
  // V2 Trust & Enrichment Fields
  enrichment?: {
    signalStrength?: number;
    provenance?: string;
    confidence?: number;
    summary?: string;
    [key: string]: any;
  };
  trustScore?: number;
  trusted?: boolean;
  trustReasons?: string[];
  enrichmentStatus?: EnrichmentStatus;
  enrichedAt?: string;
}

export interface HarvestOptions {
  testCase: string;
  category: string; // This is now the categoryId
  credentials?: {
    dataforseo?: {
      login?: string;
      password?: string;
    };
    gemini?: {
      apiKey?: string;
    };
  };
}

export interface CategoryBaseline {
  id: string;
  category: string;
  demandIndex?: number;
  engagementReadiness?: number;
  demandSpread?: string;
  shortlist?: string[];
  consumerDescription?: string;
  anchors: string[];
  subCategories: string[];
  defaultKeywords: string[];
  kantarMapping?: string;
  nielsenMapping?: string;
  coverageNotes?: string;
  keyBrands?: string[];
}

export type LogLevel = 'PLANNER' | 'BUDGET' | 'PROVIDER' | 'PERSISTENCE' | 'WARN' | 'ERROR' | 'INFO';

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  details?: any;
}

export interface RunCheckpoint {
  id: string;
  mode: 'STAGING' | 'PROD';
  status: 'RUNNING' | 'COMPLETED' | 'FAILED' | 'ABORTED_QUOTA';
  testCase: string;
  startedAt: string;
  updatedAt: string;
  completedAt?: string;
  progress: {
    totalCategories: number;
    doneCategories: string[]; // List of categoryIds
    currentCategory?: string;
  };
  counts: {
    attempted: number;
    persisted: number;
    enrichedOk: number;
    trusted: number;
  };
  error?: string;
}
