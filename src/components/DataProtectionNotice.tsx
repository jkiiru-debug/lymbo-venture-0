import React from 'react';
import { ShieldAlert, Lock, Trash2, CheckCircle2 } from 'lucide-react';

export const DataProtectionNotice: React.FC = () => {
  return (
    <div className="bg-amber-50/90 border border-amber-300/80 rounded-xl p-4 sm:p-5 shadow-sm text-stone-800">
      <div className="flex items-start gap-3">
        <div className="p-2 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 shrink-0 mt-0.5">
          <ShieldAlert className="w-5 h-5 text-amber-800" />
        </div>
        <div className="flex-1 text-xs sm:text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <h4 className="font-bold text-amber-950 flex items-center gap-2 text-sm sm:text-base">
              <span>Personal Data Protection Notice</span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-200/80 text-amber-900 border border-amber-300 font-semibold">
                Kenya Data Protection Act No. 24 of 2019
              </span>
            </h4>
            <div className="flex items-center gap-1.5 text-emerald-800 text-xs font-semibold">
              <Lock className="w-3.5 h-3.5 text-emerald-700" />
              <span>In-Memory Session Only</span>
            </div>
          </div>
          <p className="text-stone-700 leading-relaxed mb-2">
            <strong>National Identity Numbers</strong> and <strong>mobile phone numbers</strong> contained in the constitution, minutes, and CDMIS member registers constitute sensitive personal data. Pursuant to Section 30 of the Data Protection Act, this information is processed exclusively for official statutory compliance auditing.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-amber-200/80 text-[11px] text-stone-700">
            <div className="flex items-center gap-1.5">
              <Trash2 className="w-3.5 h-3.5 text-rose-700 shrink-0" />
              <span>Zero file persistence on server</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>Never guess unclear data (flagged)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>Wiped upon session conclusion</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
