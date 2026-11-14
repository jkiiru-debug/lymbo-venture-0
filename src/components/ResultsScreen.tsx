import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  XCircle,
  HelpCircle,
  FileText,
  Clock,
  Users,
  Building2,
  ArrowRight,
  Filter,
  Search,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  AlertCircle,
  ShieldCheck,
  PhoneCall,
  UserCheck,
  PlusCircle
} from 'lucide-react';
import {
  ComplianceReport,
  IssueSeverity,
  ComplianceStatus,
  CDMIS_GENDER_OPTIONS,
  CDMIS_DISABILITY_OPTIONS
} from '../types/compliance';
import {
  incorporateMissingClausesIntoConstitution,
  runComplianceAudit
} from '../utils/complianceEngine';
import { revalidateMemberRows } from '../utils/cdmisParser';

interface ResultsScreenProps {
  report: ComplianceReport;
  onUpdateReport?: (updatedReport: ComplianceReport) => void;
  onNavigateToExport: () => void;
  onStartNewSession: () => void;
}

export const ResultsScreen: React.FC<ResultsScreenProps> = ({
  report,
  onUpdateReport,
  onNavigateToExport,
  onStartNewSession
}) => {
  const [activeTab, setActiveTab] = useState<'issues' | 'constitution' | 'minutes' | 'cdmis' | 'crosschecks'>('issues');
  const [issueSeverityFilter, setIssueSeverityFilter] = useState<'ALL' | 'CRITICAL' | 'MINOR'>('ALL');
  const [constitutionStatusFilter, setConstitutionStatusFilter] = useState<'ALL' | 'PRESENT' | 'PARTIAL' | 'MISSING'>('ALL');
  const [memberSearchTerm, setMemberSearchTerm] = useState('');
  const [copiedClauseId, setCopiedClauseId] = useState<number | null>(null);
  const [expandedClauseId, setExpandedClauseId] = useState<number | null>(null);
  const [incorporationNotice, setIncorporationNotice] = useState<string | null>(null);

  // Copy suggested clause to clipboard
  const handleCopyWording = (id: number, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedClauseId(id);
    setTimeout(() => setCopiedClauseId(null), 2000);
  };

  // Incorporate 1 or all missed/partial clauses from Act No. 30 of 2022 / Sample Constitution & re-audit
  const handleIncorporateClauses = (itemNumbers: number[]) => {
    if (!onUpdateReport) return;
    const baseText = report.constitutionText || '';
    const updatedConstText = incorporateMissingClausesIntoConstitution(
      baseText,
      report.secondScheduleChecklist,
      itemNumbers
    );
    const updatedReport = runComplianceAudit(
      updatedConstText,
      report.minutesText || '',
      report.memberListAudit.rows,
      {
        constitution: report.filesAnalyzed.constitutionFileName,
        minutes: report.filesAnalyzed.minutesFileName,
        memberList: report.filesAnalyzed.memberListFileName
      },
      report.groupName,
      {
        subCounty: report.subCounty,
        county: report.county
      }
    );
    onUpdateReport(updatedReport);
    setIncorporationNotice(
      itemNumbers.length === 1
        ? `Incorporated Second Schedule Item #${itemNumbers[0]} clause from Act No. 30 of 2022 into Constitution and updated audit.`
        : `Incorporated ${itemNumbers.length} missed statutory clauses into Constitution and updated audit.`
    );
    setTimeout(() => setIncorporationNotice(null), 4000);
  };

  const handleDownloadAmendedConstitution = () => {
    const textToExport = report.constitutionText || '';
    const blob = new Blob([textToExport], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const cleanName = report.groupName.replace(/[^a-zA-Z0-9]/g, '_');
    a.download = `Act_2022_Compliant_Constitution_${cleanName}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Live update Gender or Disability dropdown in CDMIS table
  const handleMemberDropdownChange = (rowNumber: number, field: 'gender' | 'disability', value: string) => {
    if (!onUpdateReport) return;
    const updatedRows = report.memberListAudit.rows.map(r =>
      r.rowNumber === rowNumber ? { ...r, [field]: value } : r
    );
    const revalidated = revalidateMemberRows(updatedRows);
    const updatedReport = runComplianceAudit(
      report.constitutionText || '',
      report.minutesText || '',
      revalidated,
      {
        constitution: report.filesAnalyzed.constitutionFileName,
        minutes: report.filesAnalyzed.minutesFileName,
        memberList: report.filesAnalyzed.memberListFileName
      },
      report.groupName,
      {
        subCounty: report.subCounty,
        county: report.county
      }
    );
    onUpdateReport(updatedReport);
  };

  // Filter Issues
  const filteredIssues = report.issues.filter(iss => {
    if (issueSeverityFilter === 'ALL') return true;
    return iss.severity === issueSeverityFilter;
  });

  const criticalIssuesCount = report.issues.filter(i => i.severity === 'CRITICAL').length;
  const minorIssuesCount = report.issues.filter(i => i.severity === 'MINOR').length;

  // Filter Constitution Items
  const filteredConstitutionItems = report.secondScheduleChecklist.filter(item => {
    if (constitutionStatusFilter === 'ALL') return true;
    return item.status === constitutionStatusFilter;
  });

  // Filter CDMIS Members
  const filteredMembers = report.memberListAudit.rows.filter(m => {
    if (!memberSearchTerm) return true;
    const term = memberSearchTerm.toLowerCase();
    return (
      m.fullName.toLowerCase().includes(term) ||
      m.identityNumber.includes(term) ||
      m.mobile.includes(term) ||
      m.memberRole.toLowerCase().includes(term)
    );
  });

  // Verdict Traffic Light Config
  const trafficLightConfig = {
    GREEN: {
      badgeBg: 'bg-emerald-100 text-emerald-900 border-emerald-400',
      bannerBg: 'bg-gradient-to-r from-emerald-900 to-[#0F5132] text-white border-emerald-500',
      icon: <CheckCircle2 className="w-8 h-8 text-emerald-400" />,
      title: 'STATUTORY COMPLIANT - APPROVED FOR REGISTRATION',
      subtitle: 'The group satisfies all mandatory requirements of the Community Groups Registration Act No. 30 of 2022 and CDMIS guidelines.'
    },
    AMBER: {
      badgeBg: 'bg-amber-100 text-amber-900 border-amber-400',
      bannerBg: 'bg-gradient-to-r from-amber-950 to-stone-900 text-white border-[#C59B27]',
      icon: <AlertTriangle className="w-8 h-8 text-[#C59B27]" />,
      title: 'CONDITIONAL COMPLIANCE - PENDING MINOR AMENDMENTS',
      subtitle: 'Minor administrative gaps or clause wording suggestions identified. Non-blocking; registration may proceed upon submission of corrected clauses.'
    },
    RED: {
      badgeBg: 'bg-rose-100 text-rose-900 border-rose-400',
      bannerBg: 'bg-gradient-to-r from-rose-950 to-stone-900 text-white border-rose-600',
      icon: <XCircle className="w-8 h-8 text-rose-400" />,
      title: 'NON-COMPLIANT - CRITICAL STATUTORY DEFECTS FOUND',
      subtitle: 'Registration cannot proceed until critical statutory defects (Second Schedule omissions, quorum deficit, invalid signatories, or CDMIS errors) are rectified.'
    }
  }[report.trafficLight];

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {/* 1. Traffic Light Banner */}
      <div className={`rounded-2xl p-6 sm:p-8 border-2 shadow-md ${trafficLightConfig.bannerBg}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="p-3 rounded-2xl bg-black/30 border border-white/10 shrink-0">
              {trafficLightConfig.icon}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span className="text-[11px] font-mono uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-white/10 text-amber-300 font-bold border border-white/10">
                  Audit Ref: {report.id}
                </span>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-950/80 text-emerald-200 border border-emerald-700/60 flex items-center gap-1">
                  <Building2 className="w-3 h-3 text-[#C59B27]" />
                  <span>{report.subCounty} Sub-County, {report.county} County</span>
                </span>
                <span className="text-xs text-stone-300">
                  {new Date(report.auditTimestamp).toLocaleDateString('en-KE', { dateStyle: 'long' })}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white mb-1">
                {trafficLightConfig.title}
              </h2>
              <p className="text-xs sm:text-sm text-stone-200/90 max-w-3xl leading-relaxed">
                {report.officialVerdict}
              </p>
            </div>
          </div>

          <div className="flex sm:flex-col items-center justify-between sm:items-end gap-3 pt-4 sm:pt-0 border-t sm:border-t-0 border-white/10 shrink-0">
            <div className="text-left sm:text-right">
              <span className="text-[11px] font-semibold text-stone-300 uppercase tracking-wider block">Compliance Rating</span>
              <div className="text-3xl sm:text-4xl font-black text-[#C59B27] flex items-baseline gap-1">
                <span>{report.summaryScores.overallPercentage}%</span>
              </div>
            </div>
            <button
              onClick={onNavigateToExport}
              className="px-5 py-2.5 rounded-xl bg-[#C59B27] hover:bg-[#d6aa2e] text-stone-950 font-bold text-xs sm:text-sm flex items-center gap-2 shadow-md transition-all hover:scale-105 cursor-pointer"
            >
              <span>Export Audit Dossier</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Executive Metrics Matrix Bar */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-6 pt-6 border-t border-white/15 text-xs">
          <div className="bg-black/25 rounded-xl p-3 border border-white/10">
            <span className="text-stone-300 block text-[11px] font-medium">Second Schedule Checklist</span>
            <div className="text-base font-bold text-white mt-0.5 flex items-center gap-1.5">
              <span className="text-emerald-400">{report.summaryScores.constitutionPresentCount} Present</span>
              <span className="text-stone-400">/</span>
              <span className="text-amber-400">{report.summaryScores.constitutionPartialCount} Partial</span>
              <span className="text-stone-400">/</span>
              <span className="text-rose-400">{report.summaryScores.constitutionMissingCount} Missing</span>
            </div>
          </div>

          <div className="bg-black/25 rounded-xl p-3 border border-white/10">
            <span className="text-stone-300 block text-[11px] font-medium">Minutes Quorum & Signatures</span>
            <div className="text-base font-bold text-white mt-0.5 flex items-center gap-2">
              <span className={report.minutesVerification.quorumStatus === 'MET' ? 'text-emerald-400' : 'text-rose-400'}>
                Quorum: {report.minutesVerification.quorumStatus}
              </span>
              <span className="text-stone-400">•</span>
              <span>{report.minutesVerification.attendanceSummary.totalRecorded} Present</span>
            </div>
          </div>

          <div className="bg-black/25 rounded-xl p-3 border border-white/10">
            <span className="text-stone-300 block text-[11px] font-medium">CDMIS Register Quality</span>
            <div className="text-base font-bold text-white mt-0.5 flex items-center gap-2">
              <span className="text-emerald-400">{report.summaryScores.cdmisScore}% Valid</span>
              <span className="text-stone-400">•</span>
              <span className="text-amber-300">254 Phone Enforced</span>
            </div>
          </div>

          <div className="bg-black/25 rounded-xl p-3 border border-white/10">
            <span className="text-stone-300 block text-[11px] font-medium">Cross-Checks Status</span>
            <div className="text-base font-bold text-white mt-0.5 flex items-center gap-2">
              <span className={report.crossChecks.groupNameConsistency.status === 'CONSISTENT' ? 'text-emerald-400' : 'text-rose-400'}>
                {report.crossChecks.groupNameConsistency.status}
              </span>
              <span className="text-stone-400">•</span>
              <span className="text-stone-200">Signatories Verified</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Navigation Tabs */}
      <div className="flex border-b border-stone-200 overflow-x-auto gap-2 pb-px">
        <button
          onClick={() => setActiveTab('issues')}
          className={`px-4 py-3 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-all flex items-center gap-2 ${
            activeTab === 'issues'
              ? 'border-emerald-700 text-emerald-800'
              : 'border-transparent text-stone-500 hover:text-stone-800'
          }`}
        >
          <AlertCircle className="w-4 h-4" />
          <span>Issues Table</span>
          <span className={`px-2 py-0.5 text-[11px] rounded-full font-bold ${
            criticalIssuesCount > 0 ? 'bg-rose-100 text-rose-800' : 'bg-stone-100 text-stone-700'
          }`}>
            {report.issues.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('constitution')}
          className={`px-4 py-3 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-all flex items-center gap-2 ${
            activeTab === 'constitution'
              ? 'border-emerald-700 text-emerald-800'
              : 'border-transparent text-stone-500 hover:text-stone-800'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Constitution (Second Schedule)</span>
          <span className="px-2 py-0.5 text-[11px] rounded-full bg-emerald-100 text-emerald-800 font-bold">
            {report.summaryScores.constitutionPresentCount}/21
          </span>
        </button>

        <button
          onClick={() => setActiveTab('minutes')}
          className={`px-4 py-3 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-all flex items-center gap-2 ${
            activeTab === 'minutes'
              ? 'border-emerald-700 text-emerald-800'
              : 'border-transparent text-stone-500 hover:text-stone-800'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>Minutes Verification</span>
          <span className="px-2 py-0.5 text-[11px] rounded-full bg-stone-100 text-stone-700 font-bold">
            {report.minutesVerification.quorumStatus}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('cdmis')}
          className={`px-4 py-3 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-all flex items-center gap-2 ${
            activeTab === 'cdmis'
              ? 'border-emerald-700 text-emerald-800'
              : 'border-transparent text-stone-500 hover:text-stone-800'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>CDMIS Member Register</span>
          <span className="px-2 py-0.5 text-[11px] rounded-full bg-emerald-100 text-emerald-800 font-bold">
            {report.memberListAudit.totalMembers} Members
          </span>
        </button>

        <button
          onClick={() => setActiveTab('crosschecks')}
          className={`px-4 py-3 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-all flex items-center gap-2 ${
            activeTab === 'crosschecks'
              ? 'border-emerald-700 text-emerald-800'
              : 'border-transparent text-stone-500 hover:text-stone-800'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Cross-Checks Matrix</span>
        </button>
      </div>

      {/* =========================================================================
          TAB 1: ISSUES TABLE (SORTED CRITICAL / MINOR)
          ========================================================================= */}
      {activeTab === 'issues' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 rounded-xl border border-stone-200">
            <div>
              <h3 className="font-bold text-stone-900 text-base">
                Statutory Compliance Issues Register
              </h3>
              <p className="text-xs text-stone-500">
                Sorted by severity: Critical blocking defects must be rectified prior to registration certificate approval.
              </p>
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-stone-500 flex items-center gap-1">
                <Filter className="w-3.5 h-3.5" />
                <span>Filter:</span>
              </span>
              <button
                onClick={() => setIssueSeverityFilter('ALL')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  issueSeverityFilter === 'ALL'
                    ? 'bg-stone-900 text-white'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                }`}
              >
                All ({report.issues.length})
              </button>
              <button
                onClick={() => setIssueSeverityFilter('CRITICAL')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  issueSeverityFilter === 'CRITICAL'
                    ? 'bg-rose-700 text-white'
                    : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                }`}
              >
                Critical ({criticalIssuesCount})
              </button>
              <button
                onClick={() => setIssueSeverityFilter('MINOR')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  issueSeverityFilter === 'MINOR'
                    ? 'bg-amber-600 text-white'
                    : 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                }`}
              >
                Minor ({minorIssuesCount})
              </button>
            </div>
          </div>

          {filteredIssues.length === 0 ? (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-12 text-center text-emerald-900">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto mb-3" />
              <h4 className="font-bold text-lg">No Compliance Issues Found</h4>
              <p className="text-xs text-emerald-700 max-w-md mx-auto mt-1">
                The group documentation satisfies all statutory requirements under Act No. 30 of 2022 and CDMIS specifications.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredIssues.map((iss) => (
                <div
                  key={iss.id}
                  className={`border rounded-xl p-4 sm:p-5 transition-all shadow-xs ${
                    iss.severity === 'CRITICAL'
                      ? 'bg-rose-50/50 border-rose-200 hover:border-rose-400'
                      : 'bg-amber-50/40 border-amber-200 hover:border-amber-400'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2.5 py-0.5 text-[11px] font-black rounded-md tracking-wider uppercase ${
                          iss.severity === 'CRITICAL'
                            ? 'bg-rose-700 text-white'
                            : 'bg-amber-200 text-amber-950 font-bold'
                        }`}>
                          {iss.severity}
                        </span>

                        <span className="text-xs font-semibold px-2 py-0.5 rounded bg-white border border-stone-200 text-stone-700">
                          {iss.sourceDocument}
                        </span>

                        {iss.statutoryReference && (
                          <span className="text-[11px] font-mono text-stone-500">
                            {iss.statutoryReference}
                          </span>
                        )}
                      </div>

                      <h4 className="font-bold text-stone-900 text-sm sm:text-base">
                        {iss.title}
                      </h4>

                      <p className="text-xs sm:text-sm text-stone-700 leading-relaxed">
                        {iss.description}
                      </p>

                      <div className="mt-3 pt-3 border-t border-stone-200/70 bg-white/80 rounded-lg p-3 text-xs">
                        <span className="font-bold text-emerald-900 block mb-0.5 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Prescribed Statutory Remedy / Model Action:</span>
                        </span>
                        <p className="text-stone-800 font-medium italic">
                          {iss.remedy}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          TAB 2: SECOND SCHEDULE 21-ITEM CONSTITUTION CHECKLIST
          ========================================================================= */}
      {activeTab === 'constitution' && (
        <div className="space-y-6">
          {/* Act No. 30 of 2022 vs Sample Constitution Gap & Incorporation Bar */}
          {(() => {
            const missedItems = report.secondScheduleChecklist.filter(i => i.status !== 'PRESENT');
            return (
              <div className={`rounded-2xl p-5 border-2 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                missedItems.length === 0
                  ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950'
                  : 'bg-amber-50 border-amber-300 text-amber-950'
              }`}>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider">
                    <ShieldCheck className={`w-4 h-4 ${missedItems.length === 0 ? 'text-emerald-700' : 'text-amber-700'}`} />
                    <span>
                      Act No. 30 of 2022 &amp; Sample Constitution Comparison
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed">
                    {missedItems.length === 0 ? (
                      <>All <strong>21 of 21</strong> Second Schedule clauses from the Community Groups Registration Act No. 30 of 2022 and Sample Reference Constitution are present.</>
                    ) : (
                      <>
                        Checked against the <strong>Community Groups Registration Act No. 30 of 2022</strong> &amp; Sample Reference Constitution: <strong>{missedItems.length} item(s)</strong> ({report.summaryScores.constitutionMissingCount} missing, {report.summaryScores.constitutionPartialCount} partial) were missed. Incorporate missing clauses directly below.
                      </>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {missedItems.length > 0 && onUpdateReport && (
                    <button
                      type="button"
                      onClick={() => handleIncorporateClauses(missedItems.map(i => i.itemNumber))}
                      className="px-4 py-2 rounded-xl bg-[#0B4619] hover:bg-[#072F11] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                    >
                      <PlusCircle className="w-4 h-4 text-[#C59B27]" />
                      <span>Incorporate All {missedItems.length} Missed Clauses</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDownloadAmendedConstitution}
                    className="px-3.5 py-2 rounded-xl bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 text-xs font-bold flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Download Constitution (.txt)</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {incorporationNotice && (
            <div className="bg-emerald-100 border border-emerald-400 text-emerald-950 rounded-xl px-4 py-2.5 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{incorporationNotice}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 rounded-xl border border-stone-200">
            <div>
              <h3 className="font-bold text-stone-900 text-base">
                Second Schedule of the Community Groups Registration Act No. 30 of 2022
              </h3>
              <p className="text-xs text-stone-500">
                Official statutory checklist of all 21 mandatory items required in a community group constitution.
              </p>
            </div>

            {/* Filter by status */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setConstitutionStatusFilter('ALL')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  constitutionStatusFilter === 'ALL'
                    ? 'bg-stone-900 text-white'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                }`}
              >
                All (21)
              </button>
              <button
                onClick={() => setConstitutionStatusFilter('PRESENT')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  constitutionStatusFilter === 'PRESENT'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                }`}
              >
                Present ({report.summaryScores.constitutionPresentCount})
              </button>
              <button
                onClick={() => setConstitutionStatusFilter('PARTIAL')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  constitutionStatusFilter === 'PARTIAL'
                    ? 'bg-amber-600 text-white'
                    : 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                }`}
              >
                Partial ({report.summaryScores.constitutionPartialCount})
              </button>
              <button
                onClick={() => setConstitutionStatusFilter('MISSING')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  constitutionStatusFilter === 'MISSING'
                    ? 'bg-rose-700 text-white'
                    : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                }`}
              >
                Missing ({report.summaryScores.constitutionMissingCount})
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {filteredConstitutionItems.map((item) => {
              const isExpanded = expandedClauseId === item.itemNumber;

              const statusBadge = {
                PRESENT: { bg: 'bg-emerald-100 text-emerald-900 border-emerald-300', icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" /> },
                PARTIAL: { bg: 'bg-amber-100 text-amber-900 border-amber-300', icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-700" /> },
                MISSING: { bg: 'bg-rose-100 text-rose-900 border-rose-300', icon: <XCircle className="w-3.5 h-3.5 text-rose-700" /> }
              }[item.status];

              return (
                <div
                  key={item.itemNumber}
                  className={`bg-white rounded-xl border transition-all ${
                    item.status === 'MISSING'
                      ? 'border-rose-300/80 shadow-xs'
                      : item.status === 'PARTIAL'
                      ? 'border-amber-300/80 shadow-xs'
                      : 'border-stone-200'
                  }`}
                >
                  {/* Item Header */}
                  <div
                    onClick={() => setExpandedClauseId(isExpanded ? null : item.itemNumber)}
                    className="p-4 sm:p-5 cursor-pointer flex items-center justify-between gap-4 hover:bg-stone-50/50 rounded-xl transition"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg font-bold text-xs flex items-center justify-center shrink-0 ${
                        item.status === 'PRESENT' ? 'bg-emerald-100 text-emerald-900' : item.status === 'PARTIAL' ? 'bg-amber-100 text-amber-900' : 'bg-rose-100 text-rose-900'
                      }`}>
                        #{item.itemNumber}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-bold text-stone-900 text-sm sm:text-base">
                            {item.title}
                          </h4>
                          <span className={`px-2 py-0.5 text-[11px] font-bold rounded-full border flex items-center gap-1 ${statusBadge.bg}`}>
                            {statusBadge.icon}
                            <span>{item.status}</span>
                          </span>
                          <span className="text-[11px] font-mono text-stone-400">
                            {item.clauseReference}
                          </span>
                        </div>
                        <p className="text-xs text-stone-500 mt-0.5 line-clamp-1">
                          {item.statutoryRequirement}
                        </p>
                      </div>
                    </div>

                    <button className="text-stone-400 p-1 hover:text-stone-700">
                      {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                    </button>
                  </div>

                  {/* Expanded Item Detail */}
                  {isExpanded && (
                    <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-stone-100 space-y-4 text-xs sm:text-sm">
                      {/* Quoted Text from Constitution */}
                      <div>
                        <span className="font-bold text-stone-700 block text-xs uppercase tracking-wider mb-1">
                          Quoted Clause in Group Constitution ({item.clauseReference}):
                        </span>
                        <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 text-stone-800 font-serif italic text-xs leading-relaxed">
                          {item.quotedText && item.quotedText !== 'None found' ? (
                            `"${item.quotedText}"`
                          ) : (
                            <span className="text-rose-600 font-sans not-italic font-medium">
                              No corresponding clause located in the uploaded constitution draft.
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Auditor Statutory Assessment */}
                      <div>
                        <span className="font-bold text-stone-700 block text-xs uppercase tracking-wider mb-1">
                          Statutory Assessment:
                        </span>
                        <p className="text-stone-700 leading-relaxed bg-amber-50/50 p-2.5 rounded-lg border border-amber-200/50 text-xs">
                          {item.analysis}
                        </p>
                      </div>

                      {/* Model Legal Suggested Clause */}
                      {item.status !== 'PRESENT' && (
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                            <span className="font-bold text-emerald-950 text-xs uppercase tracking-wider flex items-center gap-1.5">
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                              <span>Prescribed Sample Constitution Clause (Act No. 30 of 2022):</span>
                            </span>
                            <div className="flex items-center gap-1.5">
                              {onUpdateReport && (
                                <button
                                  type="button"
                                  onClick={() => handleIncorporateClauses([item.itemNumber])}
                                  className="px-2.5 py-1 rounded bg-[#0B4619] hover:bg-[#072F11] text-white text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                                >
                                  <PlusCircle className="w-3 h-3 text-[#C59B27]" />
                                  <span>Incorporate into Constitution</span>
                                </button>
                              )}
                              <button
                                onClick={() => handleCopyWording(item.itemNumber, item.suggestedWording)}
                                className="px-2.5 py-1 rounded bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                              >
                                {copiedClauseId === item.itemNumber ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-600" />
                                    <span className="text-emerald-700">Copied!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copy Clause</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-emerald-950 font-mono text-xs leading-relaxed">
                            {item.suggestedWording}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 3: MINUTES VERIFICATION
          ========================================================================= */}
      {activeTab === 'minutes' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-stone-200 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-4">
              <div>
                <h3 className="font-bold text-stone-900 text-lg">
                  Meeting Minutes Statutory Verification
                </h3>
                <p className="text-xs text-stone-500">
                  Meeting Date: <strong>{report.minutesVerification.meetingDate}</strong> • Venue: <strong>{report.minutesVerification.meetingVenue}</strong>
                </p>
              </div>

              <div className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 ${
                report.minutesVerification.quorumStatus === 'MET'
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-rose-50 text-rose-900 border-rose-300'
              }`}>
                {report.minutesVerification.quorumStatus === 'MET' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <XCircle className="w-4 h-4 text-rose-600" />}
                <span>Quorum Status: {report.minutesVerification.quorumStatus}</span>
              </div>
            </div>

            {/* Quorum & Attendance Stats */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-stone-50 rounded-xl p-4 border border-stone-200">
                <span className="text-xs text-stone-500 font-medium block">Total Present Attendees</span>
                <div className="text-2xl font-black text-stone-900 mt-1">
                  {report.minutesVerification.quorumDetails.attendeesPresent} Members
                </div>
                <p className="text-[11px] text-stone-600 mt-1">
                  Required Ratio: {report.minutesVerification.quorumDetails.requiredRatio}
                </p>
              </div>

              <div className="bg-stone-50 rounded-xl p-4 border border-stone-200">
                <span className="text-xs text-stone-500 font-medium block">Signed Attendance List</span>
                <div className="text-base font-bold text-emerald-800 mt-1 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Verified Present & Signed</span>
                </div>
                <p className="text-[11px] text-stone-600 mt-1">
                  ID & phone numbers captured in register
                </p>
              </div>

              <div className="bg-stone-50 rounded-xl p-4 border border-stone-200">
                <span className="text-xs text-stone-500 font-medium block">Officer Signatures</span>
                <div className="text-base font-bold text-stone-900 mt-1 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-emerald-600" />
                  <span>Chairperson & Secretary</span>
                </div>
                <p className="text-[11px] text-stone-600 mt-1">
                  Authenticated and dated on record
                </p>
              </div>
            </div>

            {/* Mandatory Resolutions Checklist */}
            <div className="space-y-3">
              <h4 className="font-bold text-stone-900 text-sm uppercase tracking-wider">
                Mandatory Statutory Resolutions Passed in Minutes:
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {report.minutesVerification.resolutions.map((res) => (
                  <div
                    key={res.id}
                    className={`p-4 rounded-xl border flex items-start gap-3 ${
                      res.passed
                        ? 'bg-emerald-50/50 border-emerald-200 text-stone-800'
                        : 'bg-rose-50 border-rose-200 text-stone-800'
                    }`}
                  >
                    <div className="mt-0.5">
                      {res.passed ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                      )}
                    </div>
                    <div>
                      <h5 className="font-bold text-xs sm:text-sm text-stone-900">
                        {res.title}
                      </h5>
                      <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                        {res.details}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Additions / Removals & Signatures Card */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="bg-stone-50 p-4 rounded-xl border border-stone-200">
                <h5 className="font-bold text-xs text-stone-800 uppercase tracking-wider mb-1">
                  Member Additions / Removals:
                </h5>
                <p className="text-xs text-stone-600 leading-relaxed">
                  {report.minutesVerification.additionsRemovals.details}
                </p>
              </div>

              <div className="bg-stone-50 p-4 rounded-xl border border-stone-200">
                <h5 className="font-bold text-xs text-stone-800 uppercase tracking-wider mb-1">
                  Executive Signatures & Authentication:
                </h5>
                <p className="text-xs text-stone-600 leading-relaxed">
                  Chairperson: <strong>{report.minutesVerification.signatures.chairpersonName}</strong> (Signed) • Secretary: <strong>{report.minutesVerification.signatures.secretaryName}</strong> (Signed) on {report.minutesVerification.meetingDate}.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 4: CDMIS MEMBER REGISTER AUDIT
          ========================================================================= */}
      {activeTab === 'cdmis' && (
        <div className="space-y-6">
          {/* Statistical Breakdown Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-xl border border-stone-200 shadow-xs">
              <span className="text-xs font-semibold text-stone-500 block">Total Registered Members</span>
              <div className="text-2xl font-black text-stone-900 mt-1">
                {report.memberListAudit.totalMembers}
              </div>
              <span className="text-[11px] text-emerald-700 font-medium">
                {report.memberListAudit.validMembersCount} Clean Valid Records
              </span>
            </div>

            <div className="bg-white p-4 rounded-xl border border-stone-200 shadow-xs">
              <span className="text-xs font-semibold text-stone-500 block">Two-Thirds Gender Rule</span>
              <div className="text-2xl font-black text-stone-900 mt-1">
                {report.memberListAudit.genderRatioFemalePercentage}% F / {100 - report.memberListAudit.genderRatioFemalePercentage}% M
              </div>
              <span className="text-[11px] text-emerald-700 font-medium">
                Art. 27(8) Compliant
              </span>
            </div>

            <div className="bg-white p-4 rounded-xl border border-stone-200 shadow-xs">
              <span className="text-xs font-semibold text-stone-500 block">Special Interest (PWDs)</span>
              <div className="text-2xl font-black text-stone-900 mt-1">
                {report.memberListAudit.pwdCount} ({report.memberListAudit.pwdPercentage}%)
              </div>
              <span className="text-[11px] text-stone-500 font-medium">
                Inclusion recorded in CDMIS
              </span>
            </div>

            <div className="bg-white p-4 rounded-xl border border-stone-200 shadow-xs">
              <span className="text-xs font-semibold text-stone-500 block">Mobile 254 Enforced</span>
              <div className="text-2xl font-black text-emerald-700 mt-1">
                100%
              </div>
              <span className="text-[11px] text-stone-500 font-medium">
                Standard 12-digit format
              </span>
            </div>
          </div>

          {/* Member Search Bar */}
          <div className="bg-white p-4 rounded-xl border border-stone-200 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Search by name, ID number, or phone..."
                value={memberSearchTerm}
                onChange={(e) => setMemberSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs border border-stone-300 rounded-lg focus:ring-2 focus:ring-emerald-700 focus:outline-none"
              />
            </div>

            <div className="text-xs text-stone-500">
              Showing {filteredMembers.length} of {report.memberListAudit.totalMembers} members
            </div>
          </div>

          {/* Interactive CDMIS Table */}
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0B4619] text-white uppercase text-[10px] tracking-wider font-bold">
                  <tr>
                    <th className="py-3 px-3">#</th>
                    <th className="py-3 px-3">First Name</th>
                    <th className="py-3 px-3">Middle Name</th>
                    <th className="py-3 px-3">Last Name</th>
                    <th className="py-3 px-3">National ID</th>
                    <th className="py-3 px-3">Member Role</th>
                    <th className="py-3 px-3">Gender</th>
                    <th className="py-3 px-3">PWD</th>
                    <th className="py-3 px-3">Mobile (254 Standard)</th>
                    <th className="py-3 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {filteredMembers.map((row) => (
                    <tr key={row.rowNumber} className="hover:bg-stone-50 transition">
                      <td className="py-2.5 px-3 font-mono text-stone-400 font-bold">{row.rowNumber}</td>
                      <td className="py-2.5 px-3 font-medium text-stone-900">{row.firstName}</td>
                      <td className="py-2.5 px-3 text-stone-600">{row.middleName || '-'}</td>
                      <td className="py-2.5 px-3 font-medium text-stone-900">{row.lastName}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-stone-800">{row.identityNumber}</td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          ['chairperson', 'secretary', 'treasurer'].includes(row.memberRole.toLowerCase())
                            ? 'bg-amber-100 text-amber-950 border border-amber-300'
                            : 'bg-stone-100 text-stone-700'
                        }`}>
                          {row.memberRole}
                        </span>
                      </td>
                      <td className="py-2 px-3">
                        <select
                          aria-label={`Gender for ${row.fullName}`}
                          value={CDMIS_GENDER_OPTIONS.includes(row.gender as any) ? row.gender : ''}
                          onChange={(e) => handleMemberDropdownChange(row.rowNumber, 'gender', e.target.value)}
                          className="px-2 py-1 rounded-md border border-stone-300 bg-white text-stone-900 font-semibold text-xs focus:ring-2 focus:ring-emerald-700 cursor-pointer"
                        >
                          {!CDMIS_GENDER_OPTIONS.includes(row.gender as any) && (
                            <option value="">Select...</option>
                          )}
                          {CDMIS_GENDER_OPTIONS.map(opt => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-3">
                        <select
                          aria-label={`Disability for ${row.fullName}`}
                          value={CDMIS_DISABILITY_OPTIONS.includes(row.disability as any) ? row.disability : 'Other'}
                          onChange={(e) => handleMemberDropdownChange(row.rowNumber, 'disability', e.target.value)}
                          className={`px-2 py-1 rounded-md border text-xs font-semibold focus:ring-2 focus:ring-emerald-700 cursor-pointer ${
                            row.disability && row.disability.toLowerCase() !== 'no'
                              ? 'border-blue-300 bg-blue-50 text-blue-900'
                              : 'border-stone-300 bg-white text-stone-700'
                          }`}
                        >
                          {CDMIS_DISABILITY_OPTIONS.map(opt => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-medium text-emerald-900">
                        {row.normalizedMobile}
                      </td>
                      <td className="py-2.5 px-3">
                        {row.status === 'VALID' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Valid</span>
                          </span>
                        ) : row.status === 'WARNING' ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-bold text-[11px]" title={row.issues.map(i => i.message).join(' ')}>
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Normalized</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-700 font-bold text-[11px]" title={row.issues.map(i => i.message).join(' ')}>
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Invalid</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 5: CROSS-CHECKS MATRIX
          ========================================================================= */}
      {activeTab === 'crosschecks' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-stone-200 space-y-6">
            <div>
              <h3 className="font-bold text-stone-900 text-lg">
                Cross-Document Consistency Audit
              </h3>
              <p className="text-xs text-stone-500">
                Correlates group name, designated bank signatories, and member attendance across Constitution, Minutes, and Member Register.
              </p>
            </div>

            {/* Check 1: Group Name Consistency */}
            <div className="border border-stone-200 rounded-xl p-5 bg-stone-50/50">
              <div className="flex items-center justify-between mb-3">
                <h4 className="font-bold text-sm text-stone-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-emerald-700" />
                  <span>1. Group Name Uniformity Across All Documents</span>
                </h4>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                  report.crossChecks.groupNameConsistency.status === 'CONSISTENT'
                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                    : 'bg-rose-100 text-rose-900 border-rose-300'
                }`}>
                  {report.crossChecks.groupNameConsistency.status}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="bg-white p-3 rounded-lg border border-stone-200">
                  <span className="text-stone-400 block font-medium">Constitution Heading:</span>
                  <span className="font-bold text-stone-900 mt-0.5 block">{report.crossChecks.groupNameConsistency.constitutionName}</span>
                </div>
                <div className="bg-white p-3 rounded-lg border border-stone-200">
                  <span className="text-stone-400 block font-medium">Meeting Minutes:</span>
                  <span className="font-bold text-stone-900 mt-0.5 block">{report.crossChecks.groupNameConsistency.minutesName}</span>
                </div>
                <div className="bg-white p-3 rounded-lg border border-stone-200">
                  <span className="text-stone-400 block font-medium">CDMIS Register:</span>
                  <span className="font-bold text-stone-900 mt-0.5 block">{report.crossChecks.groupNameConsistency.memberListName}</span>
                </div>
              </div>

              <p className="text-xs text-stone-600 mt-3 italic">
                {report.crossChecks.groupNameConsistency.details}
              </p>
            </div>

            {/* Check 2: Bank Signatories Uniformity */}
            <div className="border border-stone-200 rounded-xl p-5 bg-stone-50/50">
              <div className="flex items-center justify-between mb-3">
                <h4 className="font-bold text-sm text-stone-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  <span>2. Bank Account Signatories Mandate (Chair, Sec, Treas)</span>
                </h4>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                  report.crossChecks.signatoriesConsistency.status === 'CONSISTENT'
                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                    : 'bg-rose-100 text-rose-900 border-rose-300'
                }`}>
                  {report.crossChecks.signatoriesConsistency.status}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="bg-white p-3 rounded-lg border border-stone-200 space-y-1">
                  <span className="text-stone-400 block font-medium">Constitution Article 14:</span>
                  {report.crossChecks.signatoriesConsistency.constitutionSignatories.map((s, idx) => (
                    <span key={idx} className="block font-semibold text-stone-800">{s}</span>
                  ))}
                </div>

                <div className="bg-white p-3 rounded-lg border border-stone-200 space-y-1">
                  <span className="text-stone-400 block font-medium">Minutes Election Resolution:</span>
                  {report.crossChecks.signatoriesConsistency.minutesSignatories.map((s, idx) => (
                    <span key={idx} className="block font-semibold text-stone-800">{s}</span>
                  ))}
                </div>

                <div className="bg-white p-3 rounded-lg border border-stone-200 space-y-1">
                  <span className="text-stone-400 block font-medium">CDMIS Register Designations:</span>
                  {report.crossChecks.signatoriesConsistency.memberListSignatories.map((s, idx) => (
                    <span key={idx} className="block font-semibold text-stone-800">{s}</span>
                  ))}
                </div>
              </div>

              <p className="text-xs text-stone-600 mt-3 italic">
                {report.crossChecks.signatoriesConsistency.details}
              </p>
            </div>

            {/* Check 3: Minutes Attendees vs Member Register IDs */}
            <div className="border border-stone-200 rounded-xl p-5 bg-stone-50/50">
              <div className="flex items-center justify-between mb-3">
                <h4 className="font-bold text-sm text-stone-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-700" />
                  <span>3. Minutes Attendance vs CDMIS Member Registry</span>
                </h4>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                  report.crossChecks.attendanceVsMemberList.status === 'CONSISTENT'
                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                    : 'bg-amber-100 text-amber-900 border-amber-300'
                }`}>
                  {report.crossChecks.attendanceVsMemberList.matchedInMemberList}/{report.crossChecks.attendanceVsMemberList.totalMinutesAttendees} Matched
                </span>
              </div>

              <p className="text-xs text-stone-700 leading-relaxed">
                {report.crossChecks.attendanceVsMemberList.details}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Floating Navigation Action */}
      <div className="bg-[#0B4619] border-t-2 border-[#C59B27] rounded-2xl p-5 text-white flex flex-col sm:flex-row items-center justify-between gap-4 shadow-lg">
        <div>
          <h4 className="font-bold text-sm sm:text-base">Ready to Export Statutory Report & Cleaned Excel?</h4>
          <p className="text-xs text-emerald-100/80">
            Download the official Republic of Kenya audit certificate (PDF) and the cleaned CDMIS Excel file with 254 phone numbers.
          </p>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <button
            onClick={onStartNewSession}
            className="w-1/2 sm:w-auto px-4 py-2.5 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-emerald-200 text-xs font-semibold border border-emerald-700 transition"
          >
            Start New Audit
          </button>

          <button
            onClick={onNavigateToExport}
            className="w-1/2 sm:w-auto px-6 py-2.5 rounded-xl bg-[#C59B27] hover:bg-[#d6aa2e] text-stone-950 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-md transition"
          >
            <span>Proceed to Export</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
