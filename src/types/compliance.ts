// TypeScript interfaces for Kenyan Group Compliance Checker
// Community Groups Registration Act No. 30 of 2022 (Second Schedule)

export type ComplianceStatus = 'PRESENT' | 'PARTIAL' | 'MISSING';
export type IssueSeverity = 'CRITICAL' | 'MINOR';
export type TrafficLightStatus = 'GREEN' | 'AMBER' | 'RED';
export type QuorumStatus = 'MET' | 'NOT_MET' | 'UNCLEAR';

export interface SecondScheduleItem {
  id: number;
  itemNumber: number;
  title: string;
  statutoryRequirement: string;
  legalBasis: string;
  status: ComplianceStatus;
  clauseReference: string;
  quotedText: string;
  analysis: string;
  suggestedWording: string;
  severity: IssueSeverity | 'COMPLIANT';
}

export interface MinutesVerification {
  meetingDate: string;
  meetingVenue: string;
  meetingType: string;
  quorumStatus: QuorumStatus;
  quorumDetails: {
    requiredRatio: string;
    totalEligible?: number;
    attendeesPresent: number;
    isQuorumSatisfied: boolean;
    remarks: string;
  };
  attendanceSummary: {
    totalRecorded: number;
    hasFullNames: boolean;
    hasIdNumbers: boolean;
    hasPhoneNumbers: boolean;
    hasSignatures: boolean;
    remarks: string;
    sampleAttendees: Array<{
      name: string;
      idNumber?: string;
      phone?: string;
      role?: string;
      signed: boolean;
      status: 'VERIFIED' | 'FLAGGED';
    }>;
  };
  resolutions: Array<{
    id: string;
    title: string;
    category: 'CONSTITUTION_ADOPTION' | 'OFFICIALS_ELECTION' | 'BANK_SIGNATORIES' | 'REGISTRATION_RESOLVE' | 'OTHER';
    passed: boolean;
    isMandatory: boolean;
    details: string;
    quotedText?: string;
  }>;
  additionsRemovals: {
    documented: boolean;
    details: string;
  };
  signatures: {
    chairpersonSigned: boolean;
    chairpersonName: string;
    chairpersonDate: string;
    secretarySigned: boolean;
    secretaryName: string;
    secretaryDate: string;
    treasurerSigned?: boolean;
    treasurerName?: string;
    signaturesConsistent: boolean;
    remarks: string;
  };
}

export interface MemberRow {
  rowNumber: number;
  firstName: string;
  middleName: string;
  lastName: string;
  fullName: string;
  identityNumber: string;
  memberRole: string;
  gender: string; // 'M' | 'F' | 'Other'
  disability: string; // 'No' | 'Yes' | specific
  groupEmail: string;
  mobile: string;
  normalizedMobile: string; // strictly 254XXXXXXXXX
  isMobileValid: boolean;
  isIdValid: boolean;
  isRoleValid: boolean;
  issues: Array<{
    field: string;
    message: string;
    severity: IssueSeverity;
  }>;
  status: 'VALID' | 'WARNING' | 'INVALID';
}

export interface MemberListAudit {
  totalMembers: number;
  validMembersCount: number;
  warningMembersCount: number;
  invalidMembersCount: number;
  maleCount: number;
  femaleCount: number;
  genderRatioFemalePercentage: number;
  twoThirdsGenderRuleCompliant: boolean;
  pwdCount: number;
  pwdPercentage: number;
  uniqueRoles: string[];
  hasDesignatedSignatories: boolean;
  officials: {
    chairperson?: MemberRow;
    secretary?: MemberRow;
    treasurer?: MemberRow;
  };
  cdmisScore: number; // 0 - 100
  rows: MemberRow[];
}

export interface CrossChecksResult {
  groupNameConsistency: {
    constitutionName: string;
    minutesName: string;
    memberListName: string;
    status: 'CONSISTENT' | 'MISMATCH' | 'UNCLEAR';
    detectedCanonicalName: string;
    details: string;
  };
  signatoriesConsistency: {
    status: 'CONSISTENT' | 'MISMATCH' | 'UNCLEAR';
    constitutionSignatories: string[];
    minutesSignatories: string[];
    memberListSignatories: string[];
    bankMandateValid: boolean; // Minimum 3 signatories (Chair, Sec, Treas)
    details: string;
  };
  attendanceVsMemberList: {
    status: 'CONSISTENT' | 'PARTIAL' | 'DISCREPANCIES_FOUND';
    totalMinutesAttendees: number;
    matchedInMemberList: number;
    unmatchedAttendees: Array<{
      name: string;
      idNumber?: string;
      reason: string;
    }>;
    idNumberMismatches: Array<{
      name: string;
      minutesId: string;
      memberListId: string;
    }>;
    phoneMismatches: Array<{
      name: string;
      minutesPhone: string;
      memberListPhone: string;
    }>;
    details: string;
  };
}

export interface ComplianceIssue {
  id: string;
  category: 'CONSTITUTION' | 'MINUTES' | 'MEMBER_LIST' | 'CROSS_CHECK';
  severity: IssueSeverity;
  title: string;
  description: string;
  statutoryReference?: string;
  sourceDocument: 'Constitution' | 'Minutes' | 'Member List' | 'Cross-Document';
  remedy: string;
  itemNumber?: number;
}

export interface ComplianceReport {
  id: string;
  auditTimestamp: string;
  auditorOffice: string;
  groupName: string;
  subCounty: string;
  county: string;
  trafficLight: TrafficLightStatus;
  executiveSummary: string;
  officialVerdict: string;
  summaryScores: {
    overallPercentage: number;
    constitutionPresentCount: number;
    constitutionPartialCount: number;
    constitutionMissingCount: number;
    constitutionScore: number; // out of 21
    minutesScore: number; // out of 10
    cdmisScore: number; // out of 100
    crossCheckScore: number; // out of 100
  };
  secondScheduleChecklist: SecondScheduleItem[];
  minutesVerification: MinutesVerification;
  memberListAudit: MemberListAudit;
  crossChecks: CrossChecksResult;
  issues: ComplianceIssue[];
  constitutionText?: string;
  minutesText?: string;
  filesAnalyzed: {
    constitutionFileName: string;
    minutesFileName: string;
    memberListFileName: string;
  };
}

export interface UploadedFilesState {
  constitutionFile: { name: string; size: number; base64?: string; text?: string } | null;
  minutesFile: { name: string; size: number; base64?: string; mimeType?: string; text?: string } | null;
  memberListFile: { name: string; size: number; data?: MemberRow[]; rawBase64?: string } | null;
}

export const CDMIS_GENDER_OPTIONS = ['Male', 'Female'] as const;

export const CDMIS_DISABILITY_OPTIONS = [
  'No',
  'Yes',
  'Physical',
  'Visual',
  'Hearing',
  'Speech',
  'Intellectual',
  'Psychosocial',
  'Multiple',
  'Other'
] as const;

