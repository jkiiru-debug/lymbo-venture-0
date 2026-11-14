import React, { useState } from 'react';
import {
  Download,
  FileText,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  CheckCircle2,
  Lock,
  ArrowLeft,
  ShieldCheck,
  AlertTriangle,
  XCircle
} from 'lucide-react';
import { ComplianceReport } from '../types/compliance';
import { exportComplianceReportPDF } from '../utils/pdfExport';
import { generateCleanedCdmisExcel } from '../utils/cdmisParser';

interface ExportScreenProps {
  report: ComplianceReport;
  onNavigateToResults: () => void;
  onStartNewSession: () => void;
}

export const ExportScreen: React.FC<ExportScreenProps> = ({
  report,
  onNavigateToResults,
  onStartNewSession
}) => {
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [excelSuccess, setExcelSuccess] = useState(false);
  const [pdfSuccess, setPdfSuccess] = useState(false);

  const criticalIssues = report.issues.filter(i => i.severity === 'CRITICAL');
  const minorIssues = report.issues.filter(i => i.severity === 'MINOR');

  // Handle PDF Export using jsPDF
  const handleExportPDF = () => {
    try {
      setDownloadingPdf(true);
      exportComplianceReportPDF(report);
      setPdfSuccess(true);
      setTimeout(() => setPdfSuccess(false), 3000);
    } catch (err) {
      console.error('PDF export error:', err);
    } finally {
      setDownloadingPdf(false);
    }
  };

  // Handle Cleaned Excel Export in strict CDMIS Format with Gender/Disability dropdowns
  const handleExportExcel = async () => {
    try {
      setDownloadingExcel(true);
      const bytes = await generateCleanedCdmisExcel(report.memberListAudit.rows, report.groupName);
      const blob = new Blob([bytes as any], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const cleanName = report.groupName.replace(/[^a-zA-Z0-9]/g, '_');
      a.download = `Cleaned_CDMIS_Members_${cleanName}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      setExcelSuccess(true);
      setTimeout(() => setExcelSuccess(false), 3000);
    } catch (err) {
      console.error('Excel export error:', err);
    } finally {
      setDownloadingExcel(false);
    }
  };

  // Handle Downloading Constitution Draft (including any incorporated clauses)
  const handleDownloadConstitution = () => {
    if (!report.constitutionText) return;
    const blob = new Blob([report.constitutionText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const cleanName = report.groupName.replace(/[^a-zA-Z0-9]/g, '_');
    a.download = `Verified_Constitution_${cleanName}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
      {/* Navigation & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button
            onClick={onNavigateToResults}
            className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 flex items-center gap-1.5 mb-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Audit Results</span>
          </button>
          <h2 className="text-2xl font-black text-stone-900 tracking-tight">
            Official Compliance Audit Dossier Export
          </h2>
          <p className="text-xs text-stone-500">
            Download the official compliance certificate (PDF) and strict CDMIS member register (.xlsx) with dropdown validations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {report.constitutionText && (
            <button
              onClick={handleDownloadConstitution}
              className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-semibold text-xs border border-emerald-300 shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-700" />
              <span>Export Constitution Text</span>
            </button>
          )}

          <button
            onClick={handlePrint}
            className="px-4 py-2 rounded-xl bg-white hover:bg-stone-50 text-stone-700 font-semibold text-xs border border-stone-300 shadow-xs flex items-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-stone-600" />
            <span>Print Certificate</span>
          </button>
        </div>
      </div>

      {/* Two Primary Export Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Card 1: Official PDF Report */}
        <div className="bg-white rounded-2xl border-2 border-stone-200 p-6 flex flex-col justify-between shadow-sm hover:border-emerald-600 transition">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
                <FileText className="w-6 h-6 text-emerald-800" />
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                jsPDF Certificate & Audit
              </span>
            </div>

            <div>
              <h3 className="text-lg font-bold text-stone-900 mb-1">
                Sub-County Statutory Audit Report (PDF)
              </h3>
              <p className="text-xs text-stone-600 leading-relaxed">
                Official inspection certificate and compliance report featuring:
              </p>
              <ul className="text-xs text-stone-600 list-disc list-inside mt-2 space-y-1">
                <li><strong>COMMUNITY GROUPS DOCUMENT VERIFICATION</strong> & {report.subCounty} Sub-County masthead</li>
                <li>Compliance status verdict & score breakdown ({report.summaryScores.overallPercentage}%)</li>
                <li>Full register of <strong>{criticalIssues.length} Critical</strong> & <strong>{minorIssues.length} Minor</strong> issues with remedies</li>
                <li>Complete 21-item Second Schedule checklist (Act No. 30 of 2022)</li>
                <li>Sub-County Social Development Officer endorsement & stamp block</li>
              </ul>
            </div>
          </div>

          <div className="pt-6 mt-6 border-t border-stone-100">
            <button
              onClick={handleExportPDF}
              disabled={downloadingPdf}
              className={`w-full py-3 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition cursor-pointer ${
                pdfSuccess
                  ? 'bg-emerald-700 text-white'
                  : 'bg-[#0B4619] hover:bg-[#072F11] text-white'
              }`}
            >
              {pdfSuccess ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>PDF Certificate Downloaded</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 text-[#C59B27]" />
                  <span>Download Audit Certificate (PDF)</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Card 2: Cleaned CDMIS Member Register (.xlsx) */}
        <div className="bg-white rounded-2xl border-2 border-stone-200 p-6 flex flex-col justify-between shadow-sm hover:border-[#C59B27] transition">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center">
                <FileSpreadsheet className="w-6 h-6 text-amber-800" />
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-300">
                Strict CDMIS .XLSX
              </span>
            </div>

            <div>
              <h3 className="text-lg font-bold text-stone-900 mb-1">
                Cleaned CDMIS Member List (.xlsx)
              </h3>
              <p className="text-xs text-stone-600 leading-relaxed">
                Strictly matches the official CDMIS upload spreadsheet structure:
              </p>
              <ul className="text-xs text-stone-600 list-disc list-inside mt-2 space-y-1">
                <li>Strict 9-column format: FirstName, MiddleName, LastName, IdentityNumber, MemberRole, Gender, Disability, Group Email, Mobile</li>
                <li>Native Excel dropdown arrow on <strong>Gender</strong> (Male / Female)</li>
                <li>Native Excel dropdown arrow on <strong>Disability</strong> (CDMIS list)</li>
                <li><strong>Mobile numbers normalized strictly to 254 format</strong> (12 digits)</li>
                <li>Audit Remarks placed safely on Sheet 2 so Sheet 1 uploads as-is</li>
              </ul>
            </div>
          </div>

          <div className="pt-6 mt-6 border-t border-stone-100">
            <button
              onClick={handleExportExcel}
              disabled={downloadingExcel}
              className={`w-full py-3 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition cursor-pointer ${
                excelSuccess
                  ? 'bg-emerald-700 text-white'
                  : 'bg-[#C59B27] hover:bg-[#d6aa2e] text-stone-950'
              }`}
            >
              {excelSuccess ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Excel Downloaded Successfully</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 text-stone-950" />
                  <span>{downloadingExcel ? 'Generating XLSX...' : 'Download Cleaned CDMIS (.xlsx)'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Official Certificate Preview Sheet */}
      <div className="bg-white border-4 border-[#0B4619] rounded-2xl p-6 sm:p-10 shadow-md space-y-6 print:border-none print:shadow-none print:p-0">
        {/* Certificate Masthead */}
        <div className="text-center pb-6 border-b-2 border-[#C59B27] space-y-1.5">
          <div className="w-10 h-10 rounded-full bg-[#0B4619] text-[#C59B27] border-2 border-[#C59B27] mx-auto mb-2 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h3 className="text-base sm:text-lg font-black text-[#0B4619] tracking-wider uppercase">
            COMMUNITY GROUPS DOCUMENT VERIFICATION
          </h3>
          <h4 className="text-xs sm:text-sm font-extrabold text-stone-900 uppercase tracking-wide">
            {report.subCounty.toUpperCase()} SUB-COUNTY SOCIAL DEVELOPMENT OFFICE • {report.county.toUpperCase()} COUNTY
          </h4>
          <p className="text-[11px] font-semibold text-stone-500 uppercase">
            Community Groups Registration Act No. 30 of 2022 • Second Schedule &amp; CDMIS Verification
          </p>
          <div className="pt-2">
            <span className="inline-block px-4 py-1 bg-stone-100 text-stone-900 rounded font-bold text-xs tracking-wider border border-stone-300">
              OFFICIAL STATUTORY COMPLIANCE CERTIFICATE
            </span>
          </div>
        </div>

        {/* Certificate Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="bg-stone-50 p-3.5 rounded-lg border border-stone-200">
            <span className="text-stone-500 block font-medium">Community Group Name:</span>
            <span className="text-sm font-extrabold text-stone-900 block mt-0.5">{report.groupName}</span>
          </div>
          <div className="bg-stone-50 p-3.5 rounded-lg border border-stone-200">
            <span className="text-stone-500 block font-medium">Audit Reference Number:</span>
            <span className="text-sm font-mono font-bold text-stone-900 block mt-0.5">{report.id}</span>
          </div>
          <div className="bg-stone-50 p-3.5 rounded-lg border border-stone-200">
            <span className="text-stone-500 block font-medium">Sub-County Queried:</span>
            <span className="font-bold text-stone-800 block mt-0.5">{report.subCounty} Sub-County, {report.county} County</span>
          </div>
          <div className="bg-stone-50 p-3.5 rounded-lg border border-stone-200">
            <span className="text-stone-500 block font-medium">Inspection Date:</span>
            <span className="font-bold text-stone-800 block mt-0.5">{new Date(report.auditTimestamp).toLocaleString('en-KE')}</span>
          </div>
        </div>

        {/* Verdict Box */}
        <div className={`p-4 rounded-xl border-2 text-center ${
          report.trafficLight === 'GREEN'
            ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
            : report.trafficLight === 'AMBER'
            ? 'bg-amber-50 border-amber-500 text-amber-950'
            : 'bg-rose-50 border-rose-500 text-rose-950'
        }`}>
          <div className="text-xs font-bold uppercase tracking-widest text-stone-500 mb-1">
            Statutory Audit Verdict ({report.trafficLight}):
          </div>
          <div className="text-base sm:text-lg font-black tracking-tight mb-1">
            {report.officialVerdict}
          </div>
          <div className="text-xs font-medium opacity-90">
            Overall Compliance Rating: <strong>{report.summaryScores.overallPercentage}%</strong> • Constitution: <strong>{report.summaryScores.constitutionPresentCount}/21 Present</strong> • CDMIS: <strong>{report.summaryScores.cdmisScore}%</strong>
          </div>
        </div>

        {/* Summary of Critical & Minor Issues inside Certificate Preview */}
        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between border-b border-stone-200 pb-1.5">
            <span className="font-bold uppercase tracking-wider text-stone-800">
              Summary of Identified Compliance Issues ({report.issues.length})
            </span>
            <div className="flex items-center gap-2 text-[11px] font-bold">
              <span className="text-rose-700">{criticalIssues.length} Critical</span>
              <span className="text-stone-300">•</span>
              <span className="text-amber-700">{minorIssues.length} Minor</span>
            </div>
          </div>

          {report.issues.length === 0 ? (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Zero critical or minor compliance defects found. Eligible for certification.</span>
            </div>
          ) : (
            <div className="max-h-52 overflow-y-auto divide-y divide-stone-100 border border-stone-200 rounded-lg">
              {report.issues.map(iss => (
                <div key={iss.id} className="p-2.5 flex items-start justify-between gap-3 bg-stone-50/40">
                  <div className="flex items-start gap-2">
                    {iss.severity === 'CRITICAL' ? (
                      <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <span className="font-bold text-stone-900">{iss.title}</span>
                      <span className="block text-[11px] text-stone-500">{iss.sourceDocument} — {iss.description}</span>
                    </div>
                  </div>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                    iss.severity === 'CRITICAL' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                  }`}>
                    {iss.severity}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Officer Signature & Rubber Stamp Block */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 pt-4 border-t border-stone-200 text-xs">
          <div className="space-y-4">
            <div className="space-y-1">
              <span className="text-stone-500 font-medium block">Auditing Officer:</span>
              <span className="font-bold text-stone-900 block">Sub-County Social Development Officer (SCSDO)</span>
              <span className="text-stone-500 block text-[11px]">{report.subCounty} Sub-County, {report.county} County</span>
            </div>
            <div className="pt-6 border-b border-stone-400 w-48"></div>
            <span className="text-[11px] text-stone-400 block">Officer Signature &amp; Date</span>
          </div>

          <div className="flex flex-col items-start sm:items-end justify-center">
            <div className="w-44 h-24 rounded-lg border-2 border-dashed border-stone-300 flex items-center justify-center text-center p-2 text-stone-400 text-[11px] font-serif">
              Official Sub-County Rubber Stamp Here
            </div>
          </div>
        </div>
      </div>

      {/* Start New Session Wiping In-Memory Data */}
      <div className="bg-stone-100 rounded-xl p-4 border border-stone-200 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs text-stone-600">
          <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>Session security: Clicking below purges all uploaded documents and in-memory caches.</span>
        </div>

        <button
          onClick={onStartNewSession}
          className="px-4 py-2 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Clear Session &amp; Audit Next Group</span>
        </button>
      </div>
    </div>
  );
};
