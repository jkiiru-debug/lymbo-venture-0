import React from 'react';
import { ShieldCheck, FileSpreadsheet, Download, RefreshCw, FileText } from 'lucide-react';
import { TrafficLightStatus } from '../types/compliance';

interface HeaderProps {
  currentScreen: 'upload' | 'results' | 'export';
  setCurrentScreen: (screen: 'upload' | 'results' | 'export') => void;
  hasResults: boolean;
  trafficLight?: TrafficLightStatus;
  groupName?: string;
  onResetSession: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentScreen,
  setCurrentScreen,
  hasResults,
  trafficLight,
  groupName,
  onResetSession
}) => {
  return (
    <header className="sticky top-0 z-50 bg-[#0B4619] border-b-4 border-[#C59B27] text-white shadow-lg">
      {/* Top Sovereign Band */}
      <div className="bg-[#072F11] border-b border-emerald-900/60 px-4 py-1.5 text-xs text-emerald-200/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium tracking-wide">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#C59B27] ring-2 ring-emerald-950"></span>
          <span>COMMUNITY GROUPS DOCUMENT VERIFICATION</span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-emerald-300">
          <span className="hidden md:inline px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-800 text-emerald-200">
            47 Counties • 290 Constituencies
          </span>
          <span className="hidden sm:inline">Sub-County Social Development Office</span>
          <span className="px-2 py-0.5 rounded bg-emerald-900/80 border border-emerald-700/50 text-amber-300 font-mono">
            Act No. 30 of 2022
          </span>
        </div>
      </div>

      {/* Main Header Container */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Brand & Crest */}
        <div className="flex items-center gap-3">
          {/* Kenya Shield & Gold Emblem */}
          <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-[#0F5132] to-[#072F11] border-2 border-[#C59B27] flex items-center justify-center shadow-md shrink-0">
            <svg viewBox="0 0 24 24" className="w-6 h-6 text-[#C59B27]" fill="currentColor">
              <path d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3zm0 2.18l6 2.25v4.66c0 4.14-2.73 8.04-6 9.15-3.27-1.11-6-5.01-6-9.15V6.43l6-2.25z"/>
              <path d="M11 7h2v6h-2zm0 8h2v2h-2z" fill="#FFF"/>
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white flex items-center gap-2">
                Group Compliance Checker
              </h1>
              {hasResults && trafficLight && (
                <span className={`px-2 py-0.5 text-xs font-bold rounded-full uppercase tracking-wider flex items-center gap-1 ${
                  trafficLight === 'GREEN'
                    ? 'bg-emerald-100 text-emerald-900 border border-emerald-400'
                    : trafficLight === 'AMBER'
                    ? 'bg-amber-100 text-amber-900 border border-amber-400'
                    : 'bg-rose-100 text-rose-900 border border-rose-400'
                }`}>
                  <span className={`w-2 h-2 rounded-full ${
                    trafficLight === 'GREEN' ? 'bg-emerald-600' : trafficLight === 'AMBER' ? 'bg-amber-600' : 'bg-rose-600'
                  }`}></span>
                  {trafficLight}
                </span>
              )}
            </div>
            <p className="text-xs text-emerald-100/80 font-normal">
              {groupName ? `Auditing: ${groupName}` : 'Statutory Second Schedule • Minutes • CDMIS Register • Cross-Checks'}
            </p>
          </div>
        </div>

        {/* Navigation Step Tabs */}
        <div className="flex items-center gap-1 bg-[#072F11] p-1 rounded-lg border border-emerald-800/80">
          <button
            onClick={() => setCurrentScreen('upload')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 ${
              currentScreen === 'upload'
                ? 'bg-[#C59B27] text-stone-900 shadow font-bold'
                : 'text-emerald-200 hover:text-white hover:bg-emerald-900/60'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>1. Upload</span>
          </button>

          <button
            onClick={() => hasResults && setCurrentScreen('results')}
            disabled={!hasResults}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 ${
              currentScreen === 'results'
                ? 'bg-[#C59B27] text-stone-900 shadow font-bold'
                : hasResults
                ? 'text-emerald-200 hover:text-white hover:bg-emerald-900/60'
                : 'text-emerald-700 cursor-not-allowed opacity-50'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>2. Results</span>
          </button>

          <button
            onClick={() => hasResults && setCurrentScreen('export')}
            disabled={!hasResults}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 ${
              currentScreen === 'export'
                ? 'bg-[#C59B27] text-stone-900 shadow font-bold'
                : hasResults
                ? 'text-emerald-200 hover:text-white hover:bg-emerald-900/60'
                : 'text-emerald-700 cursor-not-allowed opacity-50'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>3. Export</span>
          </button>

          {hasResults && (
            <button
              onClick={onResetSession}
              title="Start New Session (Wipes in-memory data)"
              className="ml-1 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:text-amber-300 hover:bg-emerald-900/60 rounded-md transition-colors flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              <span className="hidden md:inline">New Audit</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
