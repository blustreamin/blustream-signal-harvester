
import React, { useState, useEffect, useMemo } from 'react';
import { Signal, LogEntry, ProviderType, WriteMode, ALL_CATEGORIES } from './types';
import { AVAILABLE_TEST_CASES, TEST_CASES } from './config/testCases';
import { CATEGORY_OPTIONS } from './config/mensCareCategories';
import { executeHarvest, executeHarvestConsolidated } from './services/harvester';
import { flushStagingV2Collection } from './services/admin';
import { logger, PersistenceResult } from './services/logger';
import { testDataForSeoCreds } from './services/providers/dataforseoClient';
import { resolveWriteMode } from './services/runConfiguration';
import { testFirestoreConnection } from './services/firebase';

// --- UI Constants ---
const TESTCASE_LABELS: Record<string, string> = {
  [TEST_CASES.REAL_DATAFORSEO_ALL_PROOF_LIVE]: "DataForSEO: Run All (Local Proof)",
  [TEST_CASES.REAL_DATAFORSEO_ALL_FIRESTORE_STAGING_LIVE]: "DataForSEO: Run All (Staging)",
  [TEST_CASES.REAL_DATAFORSEO_ALL_PERSISTENCE_LIVE]: "DataForSEO: Run All (Prod)",
  [TEST_CASES.CATEGORY_ALL_PLATFORMS_FIRESTORE_STAGING]: "Cat-Specific: All Platforms (Staging)",
  [TEST_CASES.CATEGORY_ALL_PLATFORMS_FIRESTORE_PROD]: "Cat-Specific: All Platforms (Prod)",
  [TEST_CASES.CONSOLIDATED_RUN_STAGING_V2]: "Consolidated Run (Staging V2)",
  [TEST_CASES.CONSOLIDATED_RUN_PROD_V2]: "Consolidated Run (Prod V2)",
};

const TAB_SIGNALS = 'SIGNALS';
const TAB_LOGS = 'LOGS';

const App: React.FC = () => {
  // --- Core State ---
  const [testCase, setTestCase] = useState<string>(AVAILABLE_TEST_CASES[0] || '');
  const [category, setCategory] = useState<string>(CATEGORY_OPTIONS[0]?.id || 'shaving');
  const [signals, setSignals] = useState<Signal[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isHarvesting, setIsHarvesting] = useState(false);
  const [isCredsModalOpen, setIsCredsModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState(TAB_SIGNALS);
  
  // --- UI State ---
  const [expandedSignalId, setExpandedSignalId] = useState<string | null>(null);
  const [logFilter, setLogFilter] = useState('');
  const [logSearch, setLogSearch] = useState('');

  // --- Persistence & Run State ---
  const [dbStatus, setDbStatus] = useState<'idle' | 'running' | 'success' | 'error'>('idle');
  const [runResult, setRunResult] = useState<PersistenceResult | null>(null);
  const [targetCollection, setTargetCollection] = useState('');
  
  // --- Flush State ---
  const [flushConfirm, setFlushConfirm] = useState('');
  const [isFlushing, setIsFlushing] = useState(false);
  
  // --- Credentials State ---
  const [dfseoLogin, setDfseoLogin] = useState('');
  const [dfseoPass, setDfseoPass] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [connectionStatus, setConnectionStatus] = useState<'unknown' | 'testing' | 'connected' | 'failed'>('unknown');
  
  // --- Firestore Connection State ---
  const [firestoreStatus, setFirestoreStatus] = useState<'unknown' | 'checking' | 'connected' | 'disconnected'>('unknown');

  // --- Initialization ---
  useEffect(() => {
    const savedLogin = localStorage.getItem('dfseo_login');
    const savedPass = localStorage.getItem('dfseo_password');
    const savedGemini = localStorage.getItem('gemini_api_key');
    if (savedLogin) setDfseoLogin(savedLogin);
    if (savedPass) setDfseoPass(savedPass);
    if (savedGemini) setGeminiKey(savedGemini);

    const handleNewLog = (entry: LogEntry) => {
      setLogs(prev => [...prev, entry]);
    };
    logger.subscribe(handleNewLog);
    
    // Subscribe to run results
    logger.subscribeResult((result) => {
      setRunResult(result);
      if (result.ok) setDbStatus('success');
      else setDbStatus('error');
    });
    
    // Initial Firestore check
    handleCheckFirestore();
  }, []);

  // --- Effect: Check connection on modal open ---
  useEffect(() => {
    if (isCredsModalOpen) {
      handleCheckFirestore();
      if (dfseoLogin && dfseoPass) {
        handleCheckConnection();
      } else {
        setConnectionStatus('unknown');
      }
    }
  }, [isCredsModalOpen]);
  
  // --- Effect: Update Target Collection ---
  useEffect(() => {
    const mode = resolveWriteMode(testCase);
    let name = 'Local Memory (No DB Write)';
    if (mode === WriteMode.FIRESTORE) name = 'signal_harvester_v2 (PROD)';
    if (mode === WriteMode.FIRESTORE_STAGING) {
      if (testCase === TEST_CASES.CONSOLIDATED_RUN_STAGING_V2) name = 'signal_harvester_v2_staging';
      else name = 'signal_harvester_staging';
    }
    setTargetCollection(name);
  }, [testCase]);

  // --- Actions ---
  const handleCheckConnection = async () => {
    if (!dfseoLogin || !dfseoPass) return;
    setConnectionStatus('testing');
    const result = await testDataForSeoCreds(dfseoLogin, dfseoPass);
    setConnectionStatus(result.ok ? 'connected' : 'failed');
  };
  
  const handleCheckFirestore = async () => {
    setFirestoreStatus('checking');
    const result = await testFirestoreConnection();
    setFirestoreStatus(result.ok ? 'connected' : 'disconnected');
  };

  const handleSaveCreds = async () => {
    await handleCheckConnection();
    localStorage.setItem('dfseo_login', dfseoLogin);
    localStorage.setItem('dfseo_password', dfseoPass);
    if (geminiKey) localStorage.setItem('gemini_api_key', geminiKey);
    setIsCredsModalOpen(false);
  };

  const handleFlushStaging = async () => {
    if (flushConfirm !== 'FLUSH') return;
    setIsFlushing(true);
    await flushStagingV2Collection();
    setIsFlushing(false);
    setFlushConfirm('');
  };

  const handleStartHarvest = async () => {
    if (!testCase) return;
    
    const isConsolidated = testCase === TEST_CASES.CONSOLIDATED_RUN_STAGING_V2 || testCase === TEST_CASES.CONSOLIDATED_RUN_PROD_V2;
    
    setIsHarvesting(true);
    setDbStatus('running');
    setSignals([]);
    setLogs([]); // Clear previous logs for clarity
    setRunResult(null);
    setActiveTab(TAB_LOGS); // Switch to logs initially to show progress
    
    try {
      const options = { 
        testCase, 
        category: isConsolidated ? ALL_CATEGORIES : category,
        credentials: {
          dataforseo: { login: dfseoLogin, password: dfseoPass },
          gemini: { apiKey: geminiKey }
        }
      };

      if (isConsolidated) {
        const mode = testCase.includes('PROD') ? 'PROD' : 'STAGING';
        await executeHarvestConsolidated({ ...options, mode });
      } else {
        const results = await executeHarvest(options);
        setSignals(results);
        if (results.length > 0) {
            setActiveTab(TAB_SIGNALS); // Auto switch back if we got data
        }
      }
    } catch (error) {
      console.error("Harvest failed", error);
      setDbStatus('error');
    } finally {
      setIsHarvesting(false);
    }
  };

  // --- Derived State ---
  const isConsolidatedSelected = testCase.includes('CONSOLIDATED');
  
  const filteredLogs = useMemo(() => {
    return logs.filter(l => {
        if (logFilter && l.level !== logFilter) return false;
        if (logSearch && !l.message.toLowerCase().includes(logSearch.toLowerCase())) return false;
        return true;
    });
  }, [logs, logFilter, logSearch]);

  const hasCreds = !!(dfseoLogin && dfseoPass);

  return (
    <div className="h-screen bg-slate-50 flex flex-col font-sans text-slate-900 antialiased overflow-hidden">
      {/* --- 1. Header --- */}
      <header className="bg-slate-900 text-white h-14 flex-none flex items-center justify-between px-6 shadow-md z-20">
        <div className="flex items-center space-x-3">
          <div className="w-6 h-6 bg-blue-500 rounded flex items-center justify-center font-bold text-xs shadow-lg shadow-blue-500/50">SH</div>
          <h1 className="text-sm font-bold tracking-tight text-slate-100">Signal Harvester <span className="opacity-50 font-normal">| Operator Console</span></h1>
        </div>
        
        <div className="flex items-center space-x-4">
            {/* System Status */}
            <div className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider flex items-center space-x-2 border ${
                firestoreStatus === 'connected' 
                ? 'bg-emerald-950/30 text-emerald-400 border-emerald-500/20' 
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}>
                <div className={`w-1.5 h-1.5 rounded-full ${firestoreStatus === 'connected' ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
                <span>
                  {firestoreStatus === 'connected' ? 'System Ready · Firestore Connected' : 'System Offline'}
                </span>
            </div>

            <button 
                onClick={() => setIsCredsModalOpen(true)}
                className={`flex items-center space-x-2 px-3 py-1.5 rounded text-xs font-bold transition-all border ${
                hasCreds 
                    ? 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-white' 
                    : 'bg-amber-900/20 text-amber-400 border-amber-500/30 animate-pulse'
                }`}
            >
                <KeyIcon className="w-3 h-3" />
                <span>Credentials</span>
            </button>
        </div>
      </header>

      {/* --- 2. Main Layout --- */}
      <div className="flex-1 flex overflow-hidden">
          
          {/* --- Left Column: Control Panel --- */}
          <aside className="w-80 flex-none bg-white border-r border-slate-200 flex flex-col shadow-sm z-10">
              <div className="p-5 flex-1 overflow-y-auto space-y-6">
                  
                  {/* Test Case Select */}
                  <div className="space-y-2">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Harvest Configuration</label>
                      <select 
                        value={testCase}
                        onChange={(e) => setTestCase(e.target.value)}
                        disabled={isHarvesting}
                        className="w-full bg-slate-50 border border-slate-200 rounded px-3 py-2 text-xs font-medium focus:ring-1 focus:ring-blue-500 outline-none transition-all"
                      >
                        {AVAILABLE_TEST_CASES.map(tc => (
                          <option key={tc} value={tc}>{TESTCASE_LABELS[tc] ?? tc}</option>
                        ))}
                      </select>
                  </div>

                  {/* Category Select */}
                  <div className="space-y-2">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Target Category</label>
                      <select 
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        disabled={isHarvesting || isConsolidatedSelected}
                        className="w-full bg-slate-50 border border-slate-200 rounded px-3 py-2 text-xs font-medium focus:ring-1 focus:ring-blue-500 outline-none disabled:bg-slate-100 disabled:text-slate-400 transition-all"
                      >
                        {isConsolidatedSelected && <option value={ALL_CATEGORIES}>[Locked] All Categories</option>}
                        {CATEGORY_OPTIONS.map(opt => (
                          <option key={opt.id} value={opt.id}>{opt.label}</option>
                        ))}
                      </select>
                  </div>

                  {/* Run Info Box */}
                  <div className="p-3 bg-slate-50 rounded border border-slate-100 space-y-2">
                      <div className="flex justify-between items-center">
                          <span className="text-[10px] text-slate-500 font-bold uppercase">Write Mode</span>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              testCase.includes('PROOF') ? 'bg-amber-100 text-amber-700' :
                              testCase.includes('STAGING') ? 'bg-blue-100 text-blue-700' :
                              'bg-purple-100 text-purple-700'
                          }`}>
                              {resolveWriteMode(testCase)}
                          </span>
                      </div>
                      <div className="flex justify-between items-center">
                          <span className="text-[10px] text-slate-500 font-bold uppercase">Target</span>
                          <span className="text-[10px] text-slate-700 font-mono truncate max-w-[120px]" title={targetCollection}>
                              {targetCollection}
                          </span>
                      </div>
                  </div>
                  
                  {/* Status Box */}
                  {dbStatus !== 'idle' && (
                      <div className={`p-3 rounded border text-xs font-bold flex items-center space-x-2 ${
                        dbStatus === 'running' ? 'bg-blue-50 text-blue-700 border-blue-200' :
                        dbStatus === 'success' ? 'bg-green-50 text-green-700 border-green-200' :
                        'bg-red-50 text-red-700 border-red-200'
                      }`}>
                          {dbStatus === 'running' && <div className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />}
                          <span>
                            {dbStatus === 'running' ? 'Execution in progress...' : 
                             dbStatus === 'success' ? 'Run Completed Successfully' : 'Run Failed'}
                          </span>
                      </div>
                  )}

                  {runResult && (
                       <div className="text-[10px] text-slate-500 space-y-1 pt-2 border-t border-slate-100">
                           <div className="flex justify-between"><span>Attempts:</span> <span>{runResult.attempted}</span></div>
                           <div className="flex justify-between"><span>Persisted:</span> <span>{runResult.succeeded}</span></div>
                           <div className="flex justify-between"><span>Failed:</span> <span>{runResult.failed}</span></div>
                       </div>
                  )}

              </div>

              {/* Primary CTA */}
              <div className="p-5 border-t border-slate-200 bg-slate-50/50">
                  <button 
                    onClick={handleStartHarvest}
                    disabled={isHarvesting || (!category && !isConsolidatedSelected)}
                    className={`w-full py-3 rounded shadow-sm text-sm font-bold flex items-center justify-center space-x-2 transition-all active:scale-[0.98] ${
                        isHarvesting 
                        ? 'bg-slate-200 text-slate-400 cursor-not-allowed' 
                        : 'bg-blue-600 hover:bg-blue-700 text-white'
                    }`}
                  >
                    {isHarvesting ? (
                        <>
                           <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                           <span>Running...</span>
                        </>
                    ) : (
                        <>
                            <PlayIcon className="w-4 h-4" />
                            <span>Start Harvest</span>
                        </>
                    )}
                  </button>
              </div>
          </aside>

          {/* --- Right Column: Results Area --- */}
          <main className="flex-1 flex flex-col bg-slate-50 min-w-0">
              {/* Tabs */}
              <div className="h-12 border-b border-slate-200 bg-white flex items-center px-6 space-x-6 sticky top-0 z-10">
                  <button 
                    onClick={() => setActiveTab(TAB_SIGNALS)}
                    className={`h-full border-b-2 px-2 text-xs font-bold uppercase tracking-wide transition-colors ${
                        activeTab === TAB_SIGNALS 
                        ? 'border-blue-500 text-blue-600' 
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                      Signals <span className="ml-1 bg-slate-100 px-1.5 py-0.5 rounded-full text-[10px] text-slate-500">{signals.length}</span>
                  </button>
                  <button 
                    onClick={() => setActiveTab(TAB_LOGS)}
                    className={`h-full border-b-2 px-2 text-xs font-bold uppercase tracking-wide transition-colors ${
                        activeTab === TAB_LOGS 
                        ? 'border-blue-500 text-blue-600' 
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                      Logs <span className="ml-1 bg-slate-100 px-1.5 py-0.5 rounded-full text-[10px] text-slate-500">{logs.length}</span>
                  </button>
              </div>

              {/* Content Area */}
              <div className="flex-1 overflow-auto p-6">
                  
                  {/* --- Signals Tab --- */}
                  {activeTab === TAB_SIGNALS && (
                      <div className="h-full flex flex-col">
                          {signals.length === 0 ? (
                              <div className="flex-1 flex flex-col items-center justify-center text-slate-400 border-2 border-dashed border-slate-200 rounded-xl m-4">
                                  <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mb-3">
                                      <SearchIcon className="w-6 h-6 text-slate-300" />
                                  </div>
                                  <h3 className="text-sm font-bold text-slate-500">No signals loaded</h3>
                                  <p className="text-xs mt-1">Select a test case and start a harvest to see data.</p>
                              </div>
                          ) : (
                             <div className="bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden flex flex-col max-h-full">
                                 {/* Table Header */}
                                 <div className="grid grid-cols-12 gap-4 px-4 py-3 bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider sticky top-0">
                                     <div className="col-span-1">Platform</div>
                                     <div className="col-span-4">Title</div>
                                     <div className="col-span-4">Snippet</div>
                                     <div className="col-span-2">Date</div>
                                     <div className="col-span-1 text-right">Details</div>
                                 </div>
                                 {/* Table Body */}
                                 <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
                                     {signals.map((signal) => {
                                         const isExpanded = expandedSignalId === signal.id;
                                         return (
                                             <div key={signal.id} className="group bg-white hover:bg-slate-50 transition-colors">
                                                 <div 
                                                    className="grid grid-cols-12 gap-4 px-4 py-3 items-start cursor-pointer"
                                                    onClick={() => setExpandedSignalId(isExpanded ? null : signal.id)}
                                                 >
                                                     <div className="col-span-1 pt-0.5">
                                                         <PlatformBadge platform={signal.platform} />
                                                     </div>
                                                     <div className="col-span-4">
                                                         <div className="text-sm font-medium text-slate-800 leading-snug line-clamp-2">{signal.title}</div>
                                                         <a 
                                                            href={signal.url} 
                                                            target="_blank" 
                                                            rel="noopener noreferrer" 
                                                            onClick={(e) => e.stopPropagation()}
                                                            className="text-[10px] text-blue-500 hover:underline mt-1 inline-block truncate max-w-full"
                                                         >
                                                             {new URL(signal.url).hostname}
                                                         </a>
                                                     </div>
                                                     <div className="col-span-4">
                                                         <div className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                                                             {signal.snippet || <span className="italic opacity-50">No snippet available</span>}
                                                         </div>
                                                     </div>
                                                     <div className="col-span-2">
                                                         <div className="text-[10px] text-slate-400">
                                                             {new Date(signal.collectedAt).toLocaleDateString()}
                                                             <br/>
                                                             {new Date(signal.collectedAt).toLocaleTimeString()}
                                                         </div>
                                                     </div>
                                                     <div className="col-span-1 text-right pt-0.5">
                                                         <ChevronIcon className={`w-4 h-4 text-slate-400 transition-transform inline-block ${isExpanded ? 'rotate-180' : ''}`} />
                                                     </div>
                                                 </div>
                                                 
                                                 {/* Expanded Row Details */}
                                                 {isExpanded && (
                                                     <div className="px-4 pb-4 pt-0 bg-slate-50/50 border-b border-slate-100 text-xs">
                                                         <div className="grid grid-cols-2 gap-6 p-3 bg-white border border-slate-200 rounded">
                                                             <div className="space-y-2">
                                                                 <div className="text-[10px] font-bold text-slate-400 uppercase">Metadata</div>
                                                                 <div className="grid grid-cols-[80px_1fr] gap-1">
                                                                     <span className="text-slate-500">ID:</span> <span className="font-mono text-slate-700 select-all">{signal.id}</span>
                                                                     <span className="text-slate-500">Query:</span> <span className="text-slate-700 italic">{signal.queryUsed}</span>
                                                                     <span className="text-slate-500">Category:</span> <span className="text-slate-700">{signal.categoryName} ({signal.categoryId})</span>
                                                                 </div>
                                                             </div>
                                                             <div className="space-y-2">
                                                                 <div className="text-[10px] font-bold text-slate-400 uppercase">Enrichment</div>
                                                                 {signal.enrichment ? (
                                                                     <div className="grid grid-cols-[80px_1fr] gap-1">
                                                                         <span className="text-slate-500">Confidence:</span> 
                                                                         <span className={`font-bold ${
                                                                            (signal.confidence || 0) > 70 ? 'text-emerald-600' : 'text-amber-600'
                                                                         }`}>{signal.confidence}%</span>
                                                                         
                                                                         <span className="text-slate-500">Provenance:</span> <span className="text-slate-700">{signal.provenance}</span>
                                                                         <span className="text-slate-500">Trust Score:</span> <span className="text-slate-700">{signal.trustScore}</span>
                                                                     </div>
                                                                 ) : (
                                                                     <span className="text-slate-400 italic">No enrichment data</span>
                                                                 )}
                                                             </div>
                                                             <div className="col-span-2 pt-2 border-t border-slate-100">
                                                                 <span className="text-[10px] font-bold text-slate-400 uppercase mr-2">Full URL:</span>
                                                                 <a href={signal.url} target="_blank" className="text-blue-600 hover:underline break-all">{signal.url}</a>
                                                             </div>
                                                         </div>
                                                     </div>
                                                 )}
                                             </div>
                                         );
                                     })}
                                 </div>
                             </div>
                          )}
                      </div>
                  )}

                  {/* --- Logs Tab --- */}
                  {activeTab === TAB_LOGS && (
                      <div className="flex flex-col h-full bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden">
                          <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center space-x-3">
                              <input 
                                type="text" 
                                placeholder="Search logs..." 
                                value={logSearch}
                                onChange={(e) => setLogSearch(e.target.value)}
                                className="flex-1 border border-slate-300 rounded px-2 py-1 text-xs outline-none focus:border-blue-500"
                              />
                              <select 
                                value={logFilter} 
                                onChange={(e) => setLogFilter(e.target.value)}
                                className="border border-slate-300 rounded px-2 py-1 text-xs outline-none bg-white"
                              >
                                  <option value="">All Levels</option>
                                  <option value="INFO">INFO</option>
                                  <option value="WARN">WARN</option>
                                  <option value="ERROR">ERROR</option>
                                  <option value="PLANNER">PLANNER</option>
                                  <option value="PROVIDER">PROVIDER</option>
                              </select>
                          </div>
                          <div className="flex-1 overflow-auto p-4 space-y-1 font-mono text-[10px]">
                              {filteredLogs.map((log, i) => (
                                  <div key={i} className="flex space-x-3 items-start border-b border-slate-50 pb-1">
                                      <span className="text-slate-400 whitespace-nowrap">{new Date(log.timestamp).toLocaleTimeString()}</span>
                                      <span className={`font-bold w-16 shrink-0 ${getLogLevelColor(log.level)}`}>{log.level}</span>
                                      <span className="text-slate-700 break-all">{log.message}</span>
                                      {log.details && (
                                          <span className="text-slate-400 truncate max-w-xs" title={JSON.stringify(log.details)}>
                                              {JSON.stringify(log.details)}
                                          </span>
                                      )}
                                  </div>
                              ))}
                              {filteredLogs.length === 0 && (
                                  <div className="text-center text-slate-400 italic py-10">No logs match your filter</div>
                              )}
                          </div>
                      </div>
                  )}

              </div>
          </main>
      </div>

      {/* --- Credentials Modal --- */}
      {isCredsModalOpen && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in duration-200">
             <div className="px-6 py-4 bg-slate-50 border-b border-slate-100 flex justify-between items-center">
                 <h3 className="font-bold text-slate-700">System Credentials</h3>
                 <button onClick={() => setIsCredsModalOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
             </div>
             
             <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
                {/* Connection Status */}
                <div className="flex items-center justify-between p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-bold text-slate-500 uppercase">Firestore Connection</span>
                    <span className={`text-xs font-bold ${firestoreStatus === 'connected' ? 'text-emerald-600' : firestoreStatus === 'disconnected' ? 'text-rose-600' : 'text-slate-500'}`}>
                      {firestoreStatus === 'checking' ? 'Checking...' : firestoreStatus === 'connected' ? 'Connected' : 'Disconnected'}
                    </span>
                  </div>
                  <button onClick={handleCheckFirestore} className="text-xs text-blue-600 font-bold hover:underline">Re-check</button>
                </div>

                <div className="space-y-3">
                    <h4 className="text-xs font-bold text-slate-800 uppercase border-b border-slate-100 pb-1">DataForSEO API</h4>
                    <div className="space-y-1">
                       <label className="text-[10px] font-bold text-slate-500">Login</label>
                       <input type="text" value={dfseoLogin} onChange={(e) => setDfseoLogin(e.target.value)} className="w-full border border-slate-300 rounded px-3 py-2 text-sm focus:border-blue-500 outline-none" placeholder="Enter login ID" />
                    </div>
                    <div className="space-y-1">
                       <label className="text-[10px] font-bold text-slate-500">Password</label>
                       <input type="password" value={dfseoPass} onChange={(e) => setDfseoPass(e.target.value)} className="w-full border border-slate-300 rounded px-3 py-2 text-sm focus:border-blue-500 outline-none" placeholder="Enter password" />
                    </div>
                </div>

                <div className="space-y-3">
                    <h4 className="text-xs font-bold text-slate-800 uppercase border-b border-slate-100 pb-1">Google Gemini API</h4>
                    <div className="space-y-1">
                       <label className="text-[10px] font-bold text-slate-500">API Key</label>
                       <input type="password" value={geminiKey} onChange={(e) => setGeminiKey(e.target.value)} className="w-full border border-slate-300 rounded px-3 py-2 text-sm focus:border-blue-500 outline-none" placeholder="Paste API Key" />
                    </div>
                </div>

                {/* Admin Tools Collapsible Area */}
                <div className="pt-4 border-t border-slate-100 space-y-4">
                   <h4 className="text-xs font-bold text-slate-800 uppercase">Admin Operations</h4>
                   
                   {/* Staging Flush */}
                   <div className="flex items-center space-x-2">
                       <input 
                         type="text" 
                         placeholder="Type FLUSH" 
                         value={flushConfirm} 
                         onChange={(e) => setFlushConfirm(e.target.value)}
                         className="border border-slate-300 rounded px-2 py-1 text-xs w-24 text-center"
                       />
                       <button 
                         onClick={handleFlushStaging} 
                         disabled={flushConfirm !== 'FLUSH' || isFlushing}
                         className="flex-1 bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 px-3 py-1 rounded text-xs font-bold disabled:opacity-50 transition-all"
                       >
                         {isFlushing ? '...' : 'Flush Staging V2'}
                       </button>
                   </div>
                </div>
             </div>
             
             <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end space-x-3">
                <button onClick={() => setIsCredsModalOpen(false)} className="px-4 py-2 text-slate-500 hover:text-slate-700 text-sm font-bold">Cancel</button>
                <button onClick={handleSaveCreds} className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-bold shadow-sm">Save Credentials</button>
             </div>
          </div>
        </div>
      )}
    </div>
  );
};

// --- Sub-components ---

const PlatformBadge = ({ platform }: { platform: ProviderType }) => {
    let color = 'bg-slate-100 text-slate-600 border-slate-200';
    if (platform === ProviderType.GOOGLE_SERP) color = 'bg-blue-50 text-blue-600 border-blue-100';
    if (platform === ProviderType.REDDIT) color = 'bg-orange-50 text-orange-600 border-orange-100';
    if (platform === ProviderType.QUORA) color = 'bg-red-50 text-red-600 border-red-100';
    if (platform === ProviderType.INSTAGRAM) color = 'bg-purple-50 text-purple-600 border-purple-100';
    if (platform === ProviderType.TWITTER) color = 'bg-sky-50 text-sky-600 border-sky-100';
    if (platform === ProviderType.AMAZON || platform === ProviderType.FLIPKART) color = 'bg-yellow-50 text-yellow-700 border-yellow-100';

    return (
        <span className={`text-[9px] px-1.5 py-0.5 rounded border font-bold uppercase tracking-wider whitespace-nowrap ${color}`}>
            {platform.replace('_SERP', '')}
        </span>
    );
};

const KeyIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
  </svg>
);

const PlayIcon = ({ className }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
);

const SearchIcon = ({ className }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
    </svg>
);

const ChevronIcon = ({ className }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
    </svg>
);

const getLogLevelColor = (level: string) => {
  switch (level) {
    case 'PLANNER': return 'text-purple-600';
    case 'PROVIDER': return 'text-blue-600';
    case 'PERSISTENCE': return 'text-indigo-600';
    case 'WARN': return 'text-amber-600';
    case 'ERROR': return 'text-rose-600 font-bold';
    case 'INFO': return 'text-emerald-600';
    default: return 'text-slate-400';
  }
};

export default App;
