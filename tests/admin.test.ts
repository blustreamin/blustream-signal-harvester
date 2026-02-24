
import { flushProdV2Once } from '../services/admin';

declare const jest: any;
declare const process: any;
declare const global: any;

// Mock Firebase
const mockSetDoc = jest.fn();
const mockGetDoc = jest.fn();
const mockUpdateDoc = jest.fn();
const mockDoc = jest.fn();
const mockCollection = jest.fn();
const mockGetDocs = jest.fn();
const mockDelete = jest.fn();
const mockCommit = jest.fn();
const mockWriteBatch = jest.fn(() => ({
  delete: mockDelete,
  commit: mockCommit
}));

jest.mock('../services/firebase', () => ({
  firestore: {},
  isFirebaseReady: true
}));

jest.mock('firebase/firestore', () => ({
  getFirestore: jest.fn(),
  doc: mockDoc,
  setDoc: mockSetDoc,
  getDoc: mockGetDoc,
  updateDoc: mockUpdateDoc,
  collection: mockCollection,
  getDocs: mockGetDocs,
  query: jest.fn(),
  limit: jest.fn(),
  writeBatch: mockWriteBatch
}));

export async function runAdminTests() {
  console.log('--- Running Admin/Flush Tests ---');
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

  // Setup Mocks Reset
  mockWriteBatch.mockClear();
  mockDelete.mockClear();
  mockCommit.mockClear();

  // Test 1: Empty Collection
  mockGetDocs.mockResolvedValueOnce({ empty: true, docs: [] });
  const res1 = await flushProdV2Once();
  assert(res1.status === 'DONE', 'Succeeds when collection empty');
  assert(mockWriteBatch.mock.calls.length === 0, 'Does not create batch if empty');

  // Test 2: Deletion
  mockGetDocs.mockResolvedValueOnce({ 
    empty: false, 
    size: 2,
    docs: [
      { ref: 'ref1' },
      { ref: 'ref2' }
    ]
  });
  
  const res2 = await flushProdV2Once();
  assert(res2.status === 'DONE', 'Succeeds when deleting docs');
  assert(mockWriteBatch.mock.calls.length === 1, 'Creates batch');
  assert(mockDelete.mock.calls.length === 2, 'Deletes all docs');
  assert(mockCommit.mock.calls.length === 1, 'Commits batch');

  // Test 3: Failure
  mockGetDocs.mockRejectedValueOnce(new Error('Firestore error'));
  const res3 = await flushProdV2Once();
  assert(res3.status === 'FAILED', 'Returns FAILED on error');
  assert(res3.message === 'Firestore error', 'Returns error message');

  console.log(`\nAdmin Tests Completed. Passed: ${passed}, Failed: ${failed}`);
}
