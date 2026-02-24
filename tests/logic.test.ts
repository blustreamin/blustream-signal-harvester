
import { postGoogleOrganicLiveAdvanced, getAuthToken, testDataForSeoCreds } from '../services/providers/dataforseoClient';
import { executeHarvest } from '../services/harvester';
import { resolveProviders, resolveWriteMode } from '../services/runConfiguration';
import { TEST_CASES } from '../config/testCases';
import { logger } from '../services/logger';
import { testFirestoreConnection } from '../services/firebase';
import { persistSignals, stripUndefinedDeep } from '../services/persistence';
import { WriteMode, ProviderType, Signal } from '../types';
import { determineSignalType, normalizeSignal } from '../utils/signalNormalizer';
import { normalizeAnchorTerms, resolveCategoryContext } from '../services/categoryContext';
import { CATEGORY_OPTIONS, CORE_CATEGORIES, COMMON_ANCHORS } from '../config/mensCareCategories';
import { buildQueryPlan, executeSerpHarvest } from '../services/queryPlanner';
import { getGeminiApiKey } from '../services/credentials';
import { batchEnrichSignals, safeJsonArrayParse, selectSignalsForEnrichment } from '../services/geminiService';

declare const jest: any;
declare const global: any;

// Mock Fetch
const mockFetch = jest.fn();
global.fetch = mockFetch;

// Mock Firebase
const mockSetDoc = jest.fn();
const mockGetDoc = jest.fn();
const mockDoc = jest.fn();
const mockCollection = jest.fn();

jest.mock('firebase/app', () => ({
  initializeApp: jest.fn(() => ({}))
}));

jest.mock('firebase/firestore', () => ({
  getFirestore: jest.fn(() => ({})),
  doc: mockDoc,
  setDoc: mockSetDoc,
  getDoc: mockGetDoc,
  collection: mockCollection
}));

// Mock DataForSEO for Plan Test
jest.mock('../services/providers/dataforseoClient', () => {
  const originalModule = jest.requireActual('../services/providers/dataforseoClient');
  return {
    ...originalModule,
    postGoogleOrganicLiveAdvanced: jest.fn()
  };
});

// Mock Google GenAI
const mockGenerateContent = jest.fn();
jest.mock('@google/genai', () => ({
  GoogleGenAI: jest.fn(() => ({
    models: {
      generateContent: mockGenerateContent
    }
  })),
  Type: {
    OBJECT: 'OBJECT',
    NUMBER: 'NUMBER',
    STRING: 'STRING'
  }
}));

import { postGoogleOrganicLiveAdvanced as mockPostDfseo } from '../services/providers/dataforseoClient';

export async function runTests() {
  console.log('--- Running Logic Tests ---');
  let passed = 0;
  let failed = 0;

  const assert = (condition: boolean, msg: string) => {
    if (condition) {
      console.log(`✅ PASS: ${msg}`);
      passed++;
    } else {
      console.error(`❌ FAIL: ${msg}`);
      failed++;
    }
  };

  // --- CREDENTIAL RESOLUTION TESTS ---
  console.log('Testing Credential Resolution...');
  const optionsWithKey = { 
    testCase: 'MOCK', 
    category: 'test', 
    credentials: { gemini: { apiKey: 'UI_KEY' } } 
  };
  assert(getGeminiApiKey(optionsWithKey) === 'UI_KEY', 'Uses key from options');
  
  // --- PARSE HARDENING TESTS (ARRAY) ---
  console.log('Testing Safe JSON Array Parse...');
  
  // 1. Fences
  const fenced = "```json\n[{\"confidence\": 80}]\n```";
  const parsed1 = safeJsonArrayParse(fenced);
  assert(parsed1.length === 1 && parsed1[0].confidence === 80, 'Parses fenced JSON array');

  // 2. Extra text
  const messy = "Here is the data: [{\"confidence\": 75}] I hope this helps.";
  const parsed2 = safeJsonArrayParse(messy);
  assert(parsed2.length === 1 && parsed2[0].confidence === 75, 'Extracts JSON array from text');

  // 3. Invalid
  try {
    safeJsonArrayParse("This is just text");
    assert(false, 'Should throw on invalid JSON');
  } catch (e) {
    assert(true, 'Throws correctly on invalid JSON');
  }

  // --- PRE-FILTER TESTS ---
  console.log('Testing Pre-filter Selection...');
  const sig = (id: string, platform: ProviderType, title: string) => ({
    id, platform, title, snippet: '', url: 'http://x.com'
  } as Signal);

  const mixedSignals = [
    sig('1', ProviderType.AMAZON, 'Great Product'), // High score
    sig('2', ProviderType.REDDIT, 'Discussion'),   // Med score
    sig('3', ProviderType.GOOGLE_SERP, 'Untitled'), // Low score
    sig('4', ProviderType.TWITTER, 'Review'),      // Med-Low but with bonus
  ];

  const selected = selectSignalsForEnrichment(mixedSignals);
  assert(selected.has('1'), 'Selects Amazon signal');
  assert(selected.has('2'), 'Selects Reddit signal');

  // --- BATCH FLOW TEST ---
  console.log('Testing Batch Enrichment Flow...');
  mockGenerateContent.mockReset();
  
  const batchSigs = [sig('b1', ProviderType.AMAZON, 'Title')];
  
  // Mock Response
  mockGenerateContent.mockResolvedValueOnce({ 
    text: JSON.stringify([{ id: 'b1', confidence: 95 }]) 
  });

  const results = await batchEnrichSignals(batchSigs, 'cat', 'key');
  const r1 = results.get('b1');
  
  assert(results.size === 1, 'Returns map');
  assert(r1?.status === 'OK', 'Status OK');
  assert(r1?.data?.confidence === 95, 'Data present');

  console.log(`\nTests Completed. Passed: ${passed}, Failed: ${failed}`);
}
