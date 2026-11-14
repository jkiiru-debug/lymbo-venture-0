import React, { useState, useMemo } from 'react';
import {
  FileText,
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertCircle,
  Download,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Building2,
  FileCheck,
  MapPin,
  Search,
  Check,
  HelpCircle,
  Hash,
  Users
} from 'lucide-react';
import { DataProtectionNotice } from './DataProtectionNotice';
import { MemberRow } from '../types/compliance';
import {
  parseExcelMemberList,
  generateEmptyCdmisTemplate,
  generateCleanedCdmisExcel
} from '../utils/cdmisParser';
import {
  SAMPLE_NEW_GROUP_DOSSIER,
  SAMPLE_EXISTING_GROUP_DOSSIER,
  SAMPLE_CONSTITUTION_TEXT,
  SAMPLE_INCOMPLETE_CONSTITUTION_TEXT,
  SAMPLE_NEW_GROUP_MINUTES_TEXT,
  SAMPLE_EXISTING_GROUP_MINUTES_TEXT,
  SAMPLE_NEW_GROUP_MEMBERS,
  SAMPLE_EXISTING_GROUP_MEMBERS
} from '../data/sampleDossiers';
import { extractTextFromPdfFile } from '../utils/pdfExtractor';
import {
  KENYA_COUNTIES_DATA,
  getAllKenyaConstituencies
} from '../data/kenyaCountiesAndSubCounties';

interface UploadScreenProps {
  onStartAudit: (params: {
    constitutionText: string;
    constitutionFileName: string;
    constitutionBase64?: string;
    minutesText: string;
    minutesFileName: string;
    minutesBase64?: string;
    minutesMimeType?: string;
    memberRows: MemberRow[];
    memberListFileName: string;
    subCounty: string;
    county: string;
  }) => void;
  isAuditing: boolean;
  auditStep: string;
}

export const UploadScreen: React.FC<UploadScreenProps> = ({
  onStartAudit,
  isAuditing,
  auditStep
}) => {
  // Group Mode: New Group Registration (Mwarauka format) vs Existing Group Compliance (Njonjo Estate format)
  const [groupType, setGroupType] = useState<'NEW_GROUP' | 'EXISTING_GROUP'>('NEW_GROUP');

  // County & Sub-County
  const [county, setCounty] = useState('Mombasa');
  const [subCounty, setSubCounty] = useState('Nyali');
  const [searchAll290Query, setSearchAll290Query] = useState('');
  const [isCustomSubCounty, setIsCustomSubCounty] = useState(false);

  // Available constituencies for current county
  const currentCountyData = useMemo(() => {
    return KENYA_COUNTIES_DATA.find(c => c.name.toLowerCase() === county.toLowerCase()) || KENYA_COUNTIES_DATA[0]; // default Mombasa
  }, [county]);

  const countyConstituencies = useMemo(() => {
    return currentCountyData.constituencies;
  }, [currentCountyData]);

  // All 290 constituencies list for universal search
  const all290Constituencies = useMemo(() => {
    return getAllKenyaConstituencies();
  }, []);

  const searchResults290 = useMemo(() => {
    if (!searchAll290Query.trim()) return [];
    const q = searchAll290Query.trim().toLowerCase();
    return all290Constituencies
      .filter(item => item.constituency.toLowerCase().includes(q) || item.county.toLowerCase().includes(q))
      .slice(0, 8);
  }, [searchAll290Query, all290Constituencies]);

  const handleSelectCounty = (newCountyName: string) => {
    setCounty(newCountyName);
    const cData = KENYA_COUNTIES_DATA.find(c => c.name.toLowerCase() === newCountyName.toLowerCase());
    if (cData && cData.constituencies.length > 0) {
      setSubCounty(cData.constituencies[0]);
      setIsCustomSubCounty(false);
    }
  };

  const handleSelectConstituencyFromSearch = (item: { constituency: string; county: string }) => {
    setCounty(item.county);
    setSubCounty(item.constituency);
    setIsCustomSubCounty(false);
    setSearchAll290Query('');
  };

  // Files state
  const [constitutionFile, setConstitutionFile] = useState<{
    name: string;
    size: number;
    text: string;
    base64?: string;
  } | null>(null);

  const [minutesFile, setMinutesFile] = useState<{
    name: string;
    size: number;
    text: string;
    base64?: string;
    mimeType?: string;
  } | null>(null);

  const [memberListFile, setMemberListFile] = useState<{
    name: string;
    size: number;
    rows: MemberRow[];
    totalRows: number;
  } | null>(null);

  const [uploadError, setUploadError] = useState<string | null>(null);

  // Handle Constitution File Upload (Real PDF / TXT text extraction)
  const handleConstitutionUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.pdf') && !file.name.toLowerCase().endsWith('.txt')) {
      setUploadError('Constitution must be a PDF document (or TXT format).');
      return;
    }

    setUploadError(null);

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      let extractedText = '';
      if (file.name.toLowerCase().endsWith('.txt')) {
        extractedText = await file.text();
      } else {
        try {
          const pdfRes = await extractTextFromPdfFile(file);
          extractedText = pdfRes.text;
        } catch (pdfErr) {
          console.warn('PDF text extraction fallback:', pdfErr);
        }
      }

      setConstitutionFile({
        name: file.name,
        size: file.size,
        text: extractedText,
        base64
      });
    } catch (err: any) {
      setUploadError(`Failed to read constitution file: ${err.message}`);
    }
  };

  // Handle Minutes File Upload (Real PDF / Image / TXT extraction)
  const handleMinutesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validTypes = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    const isPdfOrImg = validTypes.includes(file.type) || /\.(pdf|png|jpe?g|webp|txt)$/i.test(file.name);

    if (!isPdfOrImg) {
      setUploadError('Minutes must be uploaded as PDF or Image (PNG, JPG) or TXT.');
      return;
    }

    setUploadError(null);

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      let extractedText = '';
      if (file.name.toLowerCase().endsWith('.txt')) {
        extractedText = await file.text();
      } else if (file.name.toLowerCase().endsWith('.pdf')) {
        try {
          const pdfRes = await extractTextFromPdfFile(file);
          extractedText = pdfRes.text;
        } catch (pdfErr) {
          console.warn('Minutes PDF extraction fallback:', pdfErr);
        }
      }

      setMinutesFile({
        name: file.name,
        size: file.size,
        text: extractedText,
        base64,
        mimeType: file.type || 'application/pdf'
      });
    } catch (err: any) {
      setUploadError(`Failed to read minutes document: ${err.message}`);
    }
  };

  // Handle Member List (Excel .xlsx, .xls, .csv)
  const handleMemberListUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);
    const reader = new FileReader();

    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result as ArrayBuffer;
        const result = parseExcelMemberList(buffer);

        if (result.errors.length > 0 && result.rows.length === 0) {
          setUploadError(result.errors.join(' '));
          return;
        }

        setMemberListFile({
          name: file.name,
          size: file.size,
          rows: result.rows,
          totalRows: result.rows.length
        });
      } catch (err: any) {
        setUploadError(`Failed to parse Excel file: ${err.message}`);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  // Load Entire Sample Dossier (All 3 Files: Sample Constitution, Sample Minutes, Sample XLSX)
  const handleLoadFullSampleDossier = (type: 'NEW_GROUP' | 'EXISTING_GROUP') => {
    setGroupType(type);
    const dossier = type === 'NEW_GROUP' ? SAMPLE_NEW_GROUP_DOSSIER : SAMPLE_EXISTING_GROUP_DOSSIER;

    setConstitutionFile({
      name: 'Sample_Constitution.pdf',
      size: 48200,
      text: dossier.constitutionText
    });

    setMinutesFile({
      name: 'Sample_Minutes.pdf',
      size: 32400,
      text: dossier.minutesText,
      mimeType: 'application/pdf'
    });

    setMemberListFile({
      name: 'Sample_Member_List.xlsx',
      size: 14500,
      rows: dossier.memberRows,
      totalRows: dossier.memberRows.length
    });

    setCounty('Mombasa');
    setSubCounty('Nyali');
    setUploadError(null);
  };

  // Individual Loaders
  const handleLoadSampleConstitution = (incomplete = false) => {
    setConstitutionFile({
      name: incomplete ? 'Sample_Incomplete_Draft_Constitution.pdf' : 'Sample_Constitution.pdf',
      size: incomplete ? 12800 : 48200,
      text: incomplete ? SAMPLE_INCOMPLETE_CONSTITUTION_TEXT : SAMPLE_CONSTITUTION_TEXT
    });
    setUploadError(null);
  };

  const handleLoadSampleMinutes = () => {
    const minutesText = groupType === 'NEW_GROUP' ? SAMPLE_NEW_GROUP_MINUTES_TEXT : SAMPLE_EXISTING_GROUP_MINUTES_TEXT;
    setMinutesFile({
      name: 'Sample_Minutes.pdf',
      size: 32400,
      text: minutesText,
      mimeType: 'application/pdf'
    });
    setUploadError(null);
  };

  const handleLoadSampleMemberList = () => {
    const memberRows = groupType === 'NEW_GROUP' ? SAMPLE_NEW_GROUP_MEMBERS : SAMPLE_EXISTING_GROUP_MEMBERS;
    setMemberListFile({
      name: 'Sample_Member_List.xlsx',
      size: 14500,
      rows: memberRows,
      totalRows: memberRows.length
    });
    setUploadError(null);
  };

  // Download Sample Constitution Text
  const handleDownloadSampleConstitution = () => {
    const blob = new Blob([SAMPLE_CONSTITUTION_TEXT], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Sample_Constitution.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Download Sample Minutes Text
  const handleDownloadSampleMinutes = () => {
    const text = groupType === 'NEW_GROUP' ? SAMPLE_NEW_GROUP_MINUTES_TEXT : SAMPLE_EXISTING_GROUP_MINUTES_TEXT;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = groupType === 'NEW_GROUP'
      ? 'Sample_Minutes_New_Group_Mwarauka_Format.txt'
      : 'Sample_Minutes_Existing_Group_Njonjo_Format.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Download Sample XLSX (Populated with imaginary names, strictly 6-9 digit IDs & Gender/Disability dropdowns)
  const handleDownloadSampleXlsx = async () => {
    const members = groupType === 'NEW_GROUP' ? SAMPLE_NEW_GROUP_MEMBERS : SAMPLE_EXISTING_GROUP_MEMBERS;
    const groupName = groupType === 'NEW_GROUP' ? 'Amani Community Self Help Group' : 'Baraka Progressive Women Group';
    const bytes = await generateCleanedCdmisExcel(members, groupName);
    const blob = new Blob([bytes as any], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Sample_Member_List.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Download Blank CDMIS Excel Template (Strict 9 columns + Gender Male/Female & Disability dropdowns)
  const handleDownloadBlankTemplate = async () => {
    const bytes = await generateEmptyCdmisTemplate();
    const blob = new Blob([bytes as any], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'CDMIS_Community_Group_Members_Template.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Trigger Audit
  const handleLaunchAudit = () => {
    if (!constitutionFile) {
      setUploadError('Please upload the Group Constitution (PDF).');
      return;
    }
    if (!minutesFile) {
      setUploadError('Please upload the Meeting Minutes (PDF or Image).');
      return;
    }
    if (!memberListFile || memberListFile.rows.length === 0) {
      setUploadError('Please upload the Member Register (Excel .xlsx matching CDMIS template).');
      return;
    }

    onStartAudit({
      constitutionText: constitutionFile.text,
      constitutionFileName: constitutionFile.name,
      constitutionBase64: constitutionFile.base64,
      minutesText: minutesFile.text,
      minutesFileName: minutesFile.name,
      minutesBase64: minutesFile.base64,
      minutesMimeType: minutesFile.mimeType,
      memberRows: memberListFile.rows,
      memberListFileName: memberListFile.name,
      subCounty,
      county
    });
  };

  const isReady = Boolean(constitutionFile && minutesFile && memberListFile);

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-8">
      {/* Office Header Card */}
      <div className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
              <Building2 className="w-3.5 h-3.5" />
              <span>Official Sub-County Social Development Registration Portal</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">
              Community Group Statutory Compliance Auditor
            </h2>
            <p className="text-stone-600 text-sm max-w-2xl leading-relaxed">
              Audits group registration dossiers against the <strong>Community Groups Registration Act No. 30 of 2022</strong> (Second Schedule 21 items), extracts resolutions, validates CDMIS member data in <strong>254 mobile format</strong>, and cross-checks official signatories.
            </p>
          </div>

          {/* Quick Action Loaders */}
          <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5 shrink-0">
            <button
              onClick={() => handleLoadFullSampleDossier('NEW_GROUP')}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-800 to-emerald-950 text-white font-semibold text-xs hover:from-emerald-700 hover:to-emerald-900 transition-all flex items-center justify-center gap-2 shadow-sm border border-[#C59B27]/40 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[#C59B27]" />
              <span>Load Sample: New Group (Mwarauka Format)</span>
            </button>

            <button
              onClick={() => handleLoadFullSampleDossier('EXISTING_GROUP')}
              className="px-4 py-2.5 rounded-xl bg-stone-900 text-white font-semibold text-xs hover:bg-stone-800 transition-all flex items-center justify-center gap-2 shadow-sm border border-stone-700 cursor-pointer"
            >
              <FileCheck className="w-4 h-4 text-[#C59B27]" />
              <span>Load Sample: Existing Group (Njonjo Estate Format)</span>
            </button>
          </div>
        </div>

        {/* Group Application Type Selector (New Group vs Existing Group) */}
        <div className="mt-6 pt-6 border-t border-stone-200">
          <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-2">
            Select Group Statutory Category & Minutes Format
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setGroupType('NEW_GROUP');
                if (minutesFile && minutesFile.name === 'Sample_Minutes.pdf') {
                  setMinutesFile({
                    ...minutesFile,
                    text: SAMPLE_NEW_GROUP_MINUTES_TEXT
                  });
                }
              }}
              className={`p-3.5 rounded-xl border-2 text-left transition flex items-start gap-3 cursor-pointer ${
                groupType === 'NEW_GROUP'
                  ? 'border-emerald-700 bg-emerald-50/70 text-emerald-950 ring-2 ring-emerald-700/20'
                  : 'border-stone-200 bg-stone-50 hover:border-stone-300 text-stone-700'
              }`}
            >
              <div className={`w-5 h-5 rounded-full flex items-center justify-center mt-0.5 shrink-0 ${
                groupType === 'NEW_GROUP' ? 'bg-emerald-700 text-white' : 'border border-stone-400 bg-white'
              }`}>
                {groupType === 'NEW_GROUP' && <Check className="w-3 h-3" />}
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold">New Group Registration</div>
                <div className="text-[11px] text-stone-600">
                  Follows <strong>Mwarauka Minutes</strong> format (Group Registration resolve, Election of Officials, KRA PIN & Account Signing Mandate).
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setGroupType('EXISTING_GROUP');
                if (minutesFile && minutesFile.name === 'Sample_Minutes.pdf') {
                  setMinutesFile({
                    ...minutesFile,
                    text: SAMPLE_EXISTING_GROUP_MINUTES_TEXT
                  });
                }
              }}
              className={`p-3.5 rounded-xl border-2 text-left transition flex items-start gap-3 cursor-pointer ${
                groupType === 'EXISTING_GROUP'
                  ? 'border-emerald-700 bg-emerald-50/70 text-emerald-950 ring-2 ring-emerald-700/20'
                  : 'border-stone-200 bg-stone-50 hover:border-stone-300 text-stone-700'
              }`}
            >
              <div className={`w-5 h-5 rounded-full flex items-center justify-center mt-0.5 shrink-0 ${
                groupType === 'EXISTING_GROUP' ? 'bg-emerald-700 text-white' : 'border border-stone-400 bg-white'
              }`}>
                {groupType === 'EXISTING_GROUP' && <Check className="w-3 h-3" />}
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold">Existing Group Compliance / Renewal</div>
                <div className="text-[11px] text-stone-600">
                  Follows <strong>Njonjo Estate Minutes</strong> format (Replacement of Certificate of Registration under Act No. 30 of 2022, reconfirmation of existing members).
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Standard Sample Downloads & CDMIS Template Bar */}
        <div className="mt-4 p-3 bg-stone-50 border border-stone-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-stone-800">
            <Download className="w-4 h-4 text-emerald-700" />
            <span>Download Sample Documents & Templates:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadSampleConstitution}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-stone-300 text-stone-700 font-semibold hover:bg-stone-100 hover:text-emerald-900 transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-700" />
              <span>Sample Constitution</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadSampleMinutes}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-stone-300 text-stone-700 font-semibold hover:bg-stone-100 hover:text-emerald-900 transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
            >
              <FileCheck className="w-3.5 h-3.5 text-emerald-700" />
              <span>Sample Minutes ({groupType === 'NEW_GROUP' ? 'Mwarauka' : 'Njonjo'})</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadSampleXlsx}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-stone-300 text-stone-700 font-semibold hover:bg-stone-100 hover:text-emerald-900 transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>Sample XLSX</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadBlankTemplate}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold hover:bg-emerald-100 transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
            >
              <Download className="w-3.5 h-3.5 text-emerald-700" />
              <span>Blank CDMIS Template (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Sub-County & County Jurisdiction (All 47 Counties & 290 Constituencies) */}
        <div className="mt-6 pt-6 border-t border-stone-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-800" />
              <span className="text-xs font-bold text-stone-900 uppercase tracking-wider">
                Sub-County Social Development Office Jurisdiction
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[11px] font-bold border border-emerald-300">
                All 47 Counties
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#C59B27]/20 text-amber-950 text-[11px] font-bold border border-[#C59B27]/40">
                All 290 Constituencies / Sub-Counties
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* County Selection (All 47 Counties) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider">
                  County Jurisdiction (47 Counties)
                </label>
                <span className="text-[11px] text-stone-500 font-mono">
                  Code: {currentCountyData.code}
                </span>
              </div>
              <select
                value={county}
                onChange={(e) => handleSelectCounty(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 bg-stone-50 text-stone-900 text-sm font-medium focus:ring-2 focus:ring-emerald-700 focus:bg-white transition"
              >
                {KENYA_COUNTIES_DATA.map((c) => (
                  <option key={c.code} value={c.name}>
                    [{c.code}] {c.name} County ({c.constituencies.length} Constituencies)
                  </option>
                ))}
              </select>
            </div>

            {/* Sub-County / Constituency Selection (290 Constituencies) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider">
                  Sub-County / Constituency ({countyConstituencies.length} in {county})
                </label>
                <button
                  type="button"
                  onClick={() => setIsCustomSubCounty(!isCustomSubCounty)}
                  className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 underline cursor-pointer"
                >
                  {isCustomSubCounty ? 'Select from list' : 'Type custom office/ward'}
                </button>
              </div>

              {isCustomSubCounty ? (
                <input
                  type="text"
                  value={subCounty}
                  onChange={(e) => setSubCounty(e.target.value)}
                  placeholder="e.g. Nyali Sub-County - Freretown Ward"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 bg-white text-stone-900 text-sm font-medium focus:ring-2 focus:ring-emerald-700 transition"
                />
              ) : (
                <select
                  value={subCounty}
                  onChange={(e) => setSubCounty(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 bg-stone-50 text-stone-900 text-sm font-medium focus:ring-2 focus:ring-emerald-700 focus:bg-white transition"
                >
                  {countyConstituencies.map((con) => (
                    <option key={con} value={con}>
                      {con} Sub-County / Constituency
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Quick Search Across All 290 Constituencies */}
          <div className="relative pt-1">
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Or quickly search any of Kenya's 290 constituencies (e.g. Nyali, Naivasha, Taveta, Mvita, Mavoko, Kibra, Turkana West)..."
                value={searchAll290Query}
                onChange={(e) => setSearchAll290Query(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-xs border border-stone-300 rounded-lg bg-stone-50/70 focus:bg-white focus:ring-2 focus:ring-emerald-700 focus:outline-none transition"
              />
              {searchAll290Query && (
                <button
                  type="button"
                  onClick={() => setSearchAll290Query('')}
                  className="absolute right-3 top-2.5 text-xs text-stone-400 hover:text-stone-700 font-bold"
                >
                  ×
                </button>
              )}
            </div>

            {/* Live Search Results Dropdown */}
            {searchResults290.length > 0 && (
              <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-stone-300 rounded-xl shadow-lg divide-y divide-stone-100 max-h-56 overflow-y-auto">
                {searchResults290.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSelectConstituencyFromSearch(item)}
                    className="w-full px-3 py-2 text-left text-xs hover:bg-emerald-50 transition flex items-center justify-between gap-2"
                  >
                    <span className="font-bold text-stone-900">
                      {item.constituency} Sub-County / Constituency
                    </span>
                    <span className="text-[11px] text-emerald-800 font-semibold px-2 py-0.5 rounded bg-emerald-100/70">
                      [{item.countyCode}] {item.county} County
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Active Jurisdiction Badge */}
          <div className="flex flex-wrap items-center justify-between text-xs text-stone-600 bg-emerald-50/60 border border-emerald-200/80 rounded-lg px-3 py-2">
            <span>
              <strong>Active Jurisdiction:</strong> {subCounty} Sub-County Social Development Office, {county} County
            </span>
            <span className="text-[11px] font-mono text-emerald-800">
              Constituency #{currentCountyData.constituencies.indexOf(subCounty) !== -1 ? currentCountyData.constituencies.indexOf(subCounty) + 1 : 'Custom'} of {currentCountyData.constituencies.length} in {county}
            </span>
          </div>
        </div>
      </div>

      {/* Statutory Rules & Data Protection Banners */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Strict ID Rule Banner */}
        <div className="bg-amber-50 border-2 border-amber-300 text-amber-950 rounded-2xl p-4 flex items-start gap-3 shadow-2xs">
          <Hash className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <div className="font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
              <span>National ID Validation Rule (Strict 6–9 Digits)</span>
            </div>
            <p className="leading-relaxed">
              Acceptable Kenyan National IDs must contain <strong>strictly 6, 7, 8, or 9 numeric digits</strong>. Any ID with less than 6 digits or more than 9 digits is invalid and will be flagged as a <strong>Critical Non-Compliance Issue</strong>.
            </p>
          </div>
        </div>

        {/* Kenya Data Protection Act 2019 Notice */}
        <div className="bg-emerald-50/80 border-2 border-emerald-300 text-emerald-950 rounded-2xl p-4 flex items-start gap-3 shadow-2xs">
          <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <div className="font-bold uppercase tracking-wider text-emerald-900">
              Kenya Data Protection Act No. 24 of 2019 Notice
            </div>
            <p className="leading-relaxed">
              National ID numbers and mobile contacts are protected personal data. All processing occurs <strong>strictly in-memory during this active session</strong> with zero server-side file retention.
            </p>
          </div>
        </div>
      </div>

      {/* Upload Error Banner */}
      {uploadError && (
        <div className="bg-rose-50 border border-rose-300 text-rose-900 rounded-xl p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-sm">
            <strong className="font-bold">Upload Error: </strong>
            <span>{uploadError}</span>
          </div>
        </div>
      )}

      {/* 3 Upload Zones Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Upload 1: Constitution (PDF) */}
        <div className={`relative bg-white border-2 rounded-2xl p-6 transition-all flex flex-col justify-between ${
          constitutionFile
            ? 'border-emerald-600 bg-emerald-50/20'
            : 'border-dashed border-stone-300 hover:border-emerald-500'
        }`}>
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-900 flex items-center justify-center font-bold">
                1
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                PDF
              </span>
            </div>

            <h3 className="font-bold text-stone-900 text-base mb-1 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-emerald-700" />
              <span>Group Constitution</span>
            </h3>
            <p className="text-xs text-stone-500 mb-4 leading-relaxed">
              Audited against all 21 mandatory items of the Second Schedule of Act No. 30 of 2022.
            </p>

            {constitutionFile ? (
              <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3 mb-4">
                <div className="flex items-center gap-2 text-emerald-900 font-semibold text-xs mb-1">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="truncate">{constitutionFile.name}</span>
                </div>
                <div className="text-[11px] text-emerald-700 pl-6">
                  {(constitutionFile.size / 1024).toFixed(1)} KB • Ready for clause extraction
                </div>
              </div>
            ) : (
              <div className="bg-stone-50 rounded-xl border border-stone-200 p-4 text-center mb-4">
                <Upload className="w-7 h-7 text-stone-400 mx-auto mb-2" />
                <p className="text-xs font-medium text-stone-700">Drop PDF here or click to browse</p>
                <p className="text-[10px] text-stone-400 mt-0.5">Maximum file size: 25 MB</p>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="block w-full">
              <input
                type="file"
                accept=".pdf,.txt"
                onChange={handleConstitutionUpload}
                className="sr-only"
              />
              <span className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-center block cursor-pointer transition border border-emerald-700 bg-emerald-800 hover:bg-emerald-900 text-white shadow-xs">
                {constitutionFile ? 'Replace Constitution PDF' : 'Select Constitution PDF'}
              </span>
            </label>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => handleLoadSampleConstitution(false)}
                className="w-full py-1.5 px-2 rounded-lg text-[11px] font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 transition border border-stone-200 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3 h-3 text-[#C59B27] shrink-0" />
                <span>Sample (Complete)</span>
              </button>
              <button
                type="button"
                onClick={() => handleLoadSampleConstitution(true)}
                className="w-full py-1.5 px-2 rounded-lg text-[11px] font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 transition border border-amber-200 flex items-center justify-center gap-1 cursor-pointer"
              >
                <AlertCircle className="w-3 h-3 text-amber-700 shrink-0" />
                <span>Sample (Missing Clauses)</span>
              </button>
            </div>
          </div>
        </div>

        {/* Upload 2: Minutes (PDF or Image) */}
        <div className={`relative bg-white border-2 rounded-2xl p-6 transition-all flex flex-col justify-between ${
          minutesFile
            ? 'border-emerald-600 bg-emerald-50/20'
            : 'border-dashed border-stone-300 hover:border-emerald-500'
        }`}>
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-900 flex items-center justify-center font-bold">
                2
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                PDF / Image
              </span>
            </div>

            <h3 className="font-bold text-stone-900 text-base mb-1 flex items-center gap-1.5">
              <FileCheck className="w-4 h-4 text-emerald-700" />
              <span>Adoption Meeting Minutes</span>
            </h3>
            <p className="text-xs text-stone-500 mb-4 leading-relaxed">
              Verifies quorum, signed attendance list, mandatory resolutions, and official signatures.
            </p>

            {minutesFile ? (
              <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3 mb-4">
                <div className="flex items-center gap-2 text-emerald-900 font-semibold text-xs mb-1">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="truncate">{minutesFile.name}</span>
                </div>
                <div className="text-[11px] text-emerald-700 pl-6">
                  {(minutesFile.size / 1024).toFixed(1)} KB • {groupType === 'NEW_GROUP' ? 'Mwarauka format' : 'Njonjo Estate format'}
                </div>
              </div>
            ) : (
              <div className="bg-stone-50 rounded-xl border border-stone-200 p-4 text-center mb-4">
                <Upload className="w-7 h-7 text-stone-400 mx-auto mb-2" />
                <p className="text-xs font-medium text-stone-700">Drop PDF or scanned Image (PNG/JPG)</p>
                <p className="text-[10px] text-stone-400 mt-0.5">Signed formation or renewal minutes</p>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="block w-full">
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"
                onChange={handleMinutesUpload}
                className="sr-only"
              />
              <span className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-center block cursor-pointer transition border border-emerald-700 bg-emerald-800 hover:bg-emerald-900 text-white shadow-xs">
                {minutesFile ? 'Replace Minutes Document' : 'Select Minutes Document'}
              </span>
            </label>

            <button
              type="button"
              onClick={handleLoadSampleMinutes}
              className="w-full py-1.5 px-3 rounded-lg text-[11px] font-semibold text-stone-600 bg-stone-100 hover:bg-stone-200 transition border border-stone-200 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-[#C59B27]" />
              <span>Load Sample Minutes ({groupType === 'NEW_GROUP' ? 'Mwarauka' : 'Njonjo'})</span>
            </button>
          </div>
        </div>

        {/* Upload 3: Member List (Excel) */}
        <div className={`relative bg-white border-2 rounded-2xl p-6 transition-all flex flex-col justify-between ${
          memberListFile
            ? 'border-emerald-600 bg-emerald-50/20'
            : 'border-dashed border-stone-300 hover:border-emerald-500'
        }`}>
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-900 flex items-center justify-center font-bold">
                3
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                Excel (.xlsx)
              </span>
            </div>

            <h3 className="font-bold text-stone-900 text-base mb-1 flex items-center gap-1.5">
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>CDMIS Member Register</span>
            </h3>
            <p className="text-xs text-stone-500 mb-4 leading-relaxed">
              Checks FirstName, MiddleName, LastName, ID (6-9 digits), Role, Gender, Disability, Email, and <strong>254 Mobile</strong>.
            </p>

            {memberListFile ? (
              <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3 mb-4">
                <div className="flex items-center gap-2 text-emerald-900 font-semibold text-xs mb-1">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="truncate">{memberListFile.name}</span>
                </div>
                <div className="text-[11px] text-emerald-700 pl-6">
                  {memberListFile.totalRows} members parsed • CDMIS schema checked
                </div>
              </div>
            ) : (
              <div className="bg-stone-50 rounded-xl border border-stone-200 p-4 text-center mb-4">
                <Upload className="w-7 h-7 text-stone-400 mx-auto mb-2" />
                <p className="text-xs font-medium text-stone-700">Drop Excel (.xlsx, .xls, .csv)</p>
                <p className="text-[10px] text-stone-400 mt-0.5">Standard 9-column CDMIS format</p>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="block w-full">
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleMemberListUpload}
                className="sr-only"
              />
              <span className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-center block cursor-pointer transition border border-emerald-700 bg-emerald-800 hover:bg-emerald-900 text-white shadow-xs">
                {memberListFile ? 'Replace Member List (.xlsx)' : 'Select Member List (.xlsx)'}
              </span>
            </label>

            <button
              type="button"
              onClick={handleLoadSampleMemberList}
              className="w-full py-1.5 px-3 rounded-lg text-[11px] font-semibold text-stone-600 bg-stone-100 hover:bg-stone-200 transition border border-stone-200 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-[#C59B27]" />
              <span>Load Sample XLSX ({groupType === 'NEW_GROUP' ? '16 members' : '10 members'})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Launch Audit Button */}
      <div className="bg-gradient-to-r from-stone-900 to-emerald-950 rounded-2xl p-6 text-white flex flex-col sm:flex-row items-center justify-between gap-6 shadow-md border-2 border-[#C59B27]/40">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#C59B27] text-xs font-bold uppercase tracking-wider">
            <ShieldCheck className="w-4 h-4" />
            <span>Statutory Verification Ready</span>
          </div>
          <h4 className="text-lg font-bold text-white">
            {isReady ? 'All 3 Required Registration Documents Loaded' : 'Awaiting Required Group Documents'}
          </h4>
          <p className="text-xs text-stone-300">
            {isReady
              ? 'Click below to initiate Second Schedule check, minutes verification, CDMIS 254 normalization, and cross-checks.'
              : 'Please load all 3 documents or click one of the "Load Sample" buttons above to test the compliance checker.'}
          </p>
        </div>

        <button
          onClick={handleLaunchAudit}
          disabled={!isReady || isAuditing}
          className={`px-8 py-3.5 rounded-xl font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-lg transition-all shrink-0 ${
            isReady && !isAuditing
              ? 'bg-[#C59B27] hover:bg-[#d6aa2e] text-stone-950 cursor-pointer hover:scale-[1.02]'
              : 'bg-stone-700 text-stone-400 cursor-not-allowed opacity-60'
          }`}
        >
          {isAuditing ? (
            <>
              <div className="w-4 h-4 border-2 border-stone-900 border-t-transparent rounded-full animate-spin"></div>
              <span>{auditStep || 'Auditing Compliance...'}</span>
            </>
          ) : (
            <>
              <span>Run Compliance Audit</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>
    </div>
  );
};
