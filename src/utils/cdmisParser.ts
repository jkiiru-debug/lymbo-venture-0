// CDMIS Member List Parser, Normalizer & Excel Generator (with Native Dropdowns)
// Uses SheetJS (xlsx) for flexible reading & ExcelJS for strict format + Excel dataValidation dropdowns

import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import {
  MemberRow,
  MemberListAudit,
  IssueSeverity,
  CDMIS_GENDER_OPTIONS,
  CDMIS_DISABILITY_OPTIONS
} from '../types/compliance';
import { CDMIS_COLUMN_HEADERS } from '../data/sampleDossiers';

/**
 * Normalizes Kenyan mobile phone number to standard 254 format.
 * Format requirement: 2547XXXXXXXX or 2541XXXXXXXX (12 digits).
 * Rule: Never guess unclear data; flag it.
 */
export function normalizeKenyanMobile(rawPhone: any): {
  normalized: string;
  isValid: boolean;
  message?: string;
  severity?: IssueSeverity;
} {
  if (rawPhone === undefined || rawPhone === null || String(rawPhone).trim() === '') {
    return {
      normalized: '',
      isValid: false,
      message: 'Mobile number is missing (Required by CDMIS in 254 format).',
      severity: 'CRITICAL'
    };
  }

  const str = String(rawPhone).trim();
  const digitsOnly = str.replace(/\D/g, '');

  // Exact 254 format: 12 digits starting with 2547 or 2541
  if (/^254[17]\d{8}$/.test(digitsOnly)) {
    return {
      normalized: digitsOnly,
      isValid: true
    };
  }

  // Local format starting with 07 or 01 (10 digits)
  if (/^0[17]\d{8}$/.test(digitsOnly)) {
    const normalized = '254' + digitsOnly.slice(1);
    return {
      normalized,
      isValid: false,
      message: `Phone entered in local format (${str}). Auto-converted to CDMIS standard: ${normalized}.`,
      severity: 'MINOR'
    };
  }

  // 9 digits without leading 0 (e.g. 712345678)
  if (/^[17]\d{8}$/.test(digitsOnly)) {
    const normalized = '254' + digitsOnly;
    return {
      normalized,
      isValid: false,
      message: `Phone entered without country code (${str}). Converted to 254 format: ${normalized}.`,
      severity: 'MINOR'
    };
  }

  return {
    normalized: str,
    isValid: false,
    message: `Invalid Kenyan phone number format "${str}". Must be 12 digits in 2547XXXXXXXX or 2541XXXXXXXX format.`,
    severity: 'CRITICAL'
  };
}

/**
 * Validates Kenyan National Identity Number.
 * Strictly enforces 6, 7, 8, or 9 numeric digits.
 */
export function validateKenyanId(rawId: any): {
  cleanId: string;
  isValid: boolean;
  message?: string;
  severity?: IssueSeverity;
} {
  if (rawId === undefined || rawId === null || String(rawId).trim() === '') {
    return {
      cleanId: '',
      isValid: false,
      message: 'National Identity Number is missing (Strictly 6, 7, 8, or 9 digits required).',
      severity: 'CRITICAL'
    };
  }

  const str = String(rawId).trim();
  const digitsOnly = str.replace(/\D/g, '');

  if (digitsOnly.length < 6) {
    return {
      cleanId: str,
      isValid: false,
      message: `ID Number "${str}" is invalid (${digitsOnly.length} digits). Kenyan National IDs must be strictly 6, 7, 8, or 9 digits. Less than 6 digits is not acceptable.`,
      severity: 'CRITICAL'
    };
  }

  if (digitsOnly.length > 9) {
    return {
      cleanId: str,
      isValid: false,
      message: `ID Number "${str}" is invalid (${digitsOnly.length} digits). Kenyan National IDs must be strictly 6, 7, 8, or 9 digits. More than 9 digits is not acceptable.`,
      severity: 'CRITICAL'
    };
  }

  if (str !== digitsOnly) {
    return {
      cleanId: digitsOnly,
      isValid: false,
      message: `ID Number "${str}" contains non-digit characters. Only numeric 6, 7, 8, or 9 digits are acceptable. Cleaned to ${digitsOnly}.`,
      severity: 'MINOR'
    };
  }

  if (digitsOnly === '12345678' || digitsOnly === '00000000' || digitsOnly === '11111111') {
    return {
      cleanId: digitsOnly,
      isValid: false,
      message: `Suspicious placeholder ID "${str}" detected. Official registration requires genuine citizen ID numbers.`,
      severity: 'CRITICAL'
    };
  }

  return {
    cleanId: digitsOnly,
    isValid: true
  };
}

/**
 * Standardize Gender strictly to 'Male' or 'Female' (matching CDMIS dropdown)
 */
export function normalizeGender(val: any): string {
  if (!val) return 'Unspecified';
  const s = String(val).trim().toUpperCase();
  if (s === 'M' || s === 'MALE' || s === 'MME') return 'Male';
  if (s === 'F' || s === 'FEMALE' || s === 'KE') return 'Female';
  return String(val).trim();
}

/**
 * Standardize Disability value matching the XLSX dropdown options
 */
export function normalizeDisability(val: any): string {
  if (!val) return 'No';
  const s = String(val).trim();
  const lower = s.toLowerCase();
  if (lower === 'no' || lower === 'none' || lower === 'nil' || lower === '-') return 'No';
  if (lower === 'yes') return 'Yes';
  const matched = CDMIS_DISABILITY_OPTIONS.find(opt => opt.toLowerCase() === lower);
  return matched || s;
}

/**
 * Parse an Excel file buffer or array buffer into MemberRow[]
 */
export function parseExcelMemberList(fileData: ArrayBuffer | Uint8Array): {
  rows: MemberRow[];
  audit: MemberListAudit;
  errors: string[];
} {
  const errors: string[] = [];
  const rows: MemberRow[] = [];

  try {
    const workbook = XLSX.read(fileData, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return { rows: [], audit: createEmptyAudit(), errors: ['Excel file contains no worksheets.'] };
    }

    const worksheet = workbook.Sheets[firstSheetName];
    const rawData = XLSX.utils.sheet_to_json<any[]>(worksheet, { header: 1 });

    if (rawData.length < 2) {
      return { rows: [], audit: createEmptyAudit(), errors: ['Excel worksheet is empty or missing data rows.'] };
    }

    // Find header row
    let headerRowIndex = 0;
    let foundHeaders: string[] = [];

    for (let i = 0; i < Math.min(5, rawData.length); i++) {
      const row = (rawData[i] || []).map(cell => String(cell || '').trim());
      const hasKeyHeaders = row.some(cell =>
        /first\s*name/i.test(cell) ||
        /id\s*number/i.test(cell) ||
        /identity/i.test(cell) ||
        /mobile/i.test(cell) ||
        /role/i.test(cell)
      );
      if (hasKeyHeaders) {
        headerRowIndex = i;
        foundHeaders = row;
        break;
      }
    }

    if (foundHeaders.length === 0) {
      foundHeaders = (rawData[0] || []).map(cell => String(cell || '').trim());
    }

    // Map strict CDMIS column indices
    const colIndex = {
      firstName: -1,
      middleName: -1,
      lastName: -1,
      identityNumber: -1,
      memberRole: -1,
      gender: -1,
      disability: -1,
      groupEmail: -1,
      mobile: -1
    };

    foundHeaders.forEach((h, idx) => {
      const clean = h.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (clean.includes('firstname') || clean === 'fname' || clean === 'first') colIndex.firstName = idx;
      else if (clean.includes('middlename') || clean === 'mname' || clean === 'middle') colIndex.middleName = idx;
      else if (clean.includes('lastname') || clean.includes('surname') || clean === 'lname' || clean === 'last') colIndex.lastName = idx;
      else if (clean.includes('id') || clean.includes('identity') || clean.includes('nationalid')) colIndex.identityNumber = idx;
      else if (clean.includes('role') || clean.includes('designation') || clean.includes('position') || clean.includes('cheo')) colIndex.memberRole = idx;
      else if (clean.includes('gender') || clean.includes('sex') || clean.includes('jinsia')) colIndex.gender = idx;
      else if (clean.includes('disability') || clean.includes('pwd') || clean.includes('specialneed')) colIndex.disability = idx;
      else if (clean.includes('email') || clean.includes('mail')) colIndex.groupEmail = idx;
      else if (clean.includes('mobile') || clean.includes('phone') || clean.includes('tel') || clean.includes('contact')) colIndex.mobile = idx;
    });

    const missingHeaders: string[] = [];
    if (colIndex.firstName === -1) missingHeaders.push('FirstName');
    if (colIndex.lastName === -1) missingHeaders.push('LastName');
    if (colIndex.identityNumber === -1) missingHeaders.push('IdentityNumber');
    if (colIndex.memberRole === -1) missingHeaders.push('MemberRole');
    if (colIndex.mobile === -1) missingHeaders.push('Mobile');

    if (missingHeaders.length > 0) {
      errors.push(`CDMIS Header mismatch: Missing mandatory columns [${missingHeaders.join(', ')}].`);
    }

    const seenIds = new Map<string, number>();

    for (let r = headerRowIndex + 1; r < rawData.length; r++) {
      const row = rawData[r];
      if (!row || row.length === 0 || row.every((c: any) => c === undefined || c === null || String(c).trim() === '')) {
        continue;
      }

      const getVal = (idx: number) => idx !== -1 && row[idx] !== undefined && row[idx] !== null ? String(row[idx]).trim() : '';

      let firstName = getVal(colIndex.firstName);
      let middleName = getVal(colIndex.middleName);
      let lastName = getVal(colIndex.lastName);
      const rawId = getVal(colIndex.identityNumber);
      const memberRole = getVal(colIndex.memberRole) || 'Member';
      const rawGender = getVal(colIndex.gender);
      const rawDisability = getVal(colIndex.disability) || 'No';
      const groupEmail = getVal(colIndex.groupEmail);
      const rawMobile = getVal(colIndex.mobile);

      const issues: Array<{ field: string; message: string; severity: IssueSeverity }> = [];

      if (!firstName && !lastName && middleName) {
        const parts = middleName.split(/\s+/);
        firstName = parts[0] || '';
        lastName = parts.slice(1).join(' ') || '';
        middleName = '';
        issues.push({
          field: 'Name',
          message: 'Full name was provided in a single field; separated into FirstName and LastName for CDMIS compliance.',
          severity: 'MINOR'
        });
      }

      if (!firstName) {
        issues.push({ field: 'FirstName', message: 'FirstName is required by CDMIS.', severity: 'CRITICAL' });
      }
      if (!lastName) {
        issues.push({ field: 'LastName', message: 'LastName is required by CDMIS.', severity: 'CRITICAL' });
      }

      const fullName = [firstName, middleName, lastName].filter(Boolean).join(' ');

      const idCheck = validateKenyanId(rawId);
      if (!idCheck.isValid && idCheck.message) {
        issues.push({ field: 'IdentityNumber', message: idCheck.message, severity: idCheck.severity || 'CRITICAL' });
      } else if (idCheck.cleanId) {
        if (seenIds.has(idCheck.cleanId)) {
          const prevRow = seenIds.get(idCheck.cleanId);
          issues.push({
            field: 'IdentityNumber',
            message: `Duplicate ID Number "${idCheck.cleanId}" already registered in row ${prevRow}. Each member must possess a unique ID.`,
            severity: 'CRITICAL'
          });
        } else {
          seenIds.set(idCheck.cleanId, r - headerRowIndex);
        }
      }

      const mobileCheck = normalizeKenyanMobile(rawMobile);
      if (!mobileCheck.isValid && mobileCheck.message) {
        issues.push({ field: 'Mobile', message: mobileCheck.message, severity: mobileCheck.severity || 'CRITICAL' });
      }

      const gender = normalizeGender(rawGender);
      if (gender === 'Unspecified' || !rawGender || !['Male', 'Female'].includes(gender)) {
        issues.push({
          field: 'Gender',
          message: 'Gender must be selected as Male or Female.',
          severity: 'MINOR'
        });
      }

      const disability = normalizeDisability(rawDisability);

      const hasCritical = issues.some(i => i.severity === 'CRITICAL');
      const hasMinor = issues.some(i => i.severity === 'MINOR');
      const status: 'VALID' | 'WARNING' | 'INVALID' = hasCritical ? 'INVALID' : hasMinor ? 'WARNING' : 'VALID';

      rows.push({
        rowNumber: r - headerRowIndex,
        firstName,
        middleName,
        lastName,
        fullName,
        identityNumber: idCheck.cleanId || rawId,
        memberRole,
        gender,
        disability,
        groupEmail,
        mobile: rawMobile,
        normalizedMobile: mobileCheck.normalized,
        isMobileValid: mobileCheck.isValid,
        isIdValid: idCheck.isValid,
        isRoleValid: Boolean(memberRole),
        issues,
        status
      });
    }

    const audit = compileMemberListAudit(rows);
    return { rows, audit, errors };
  } catch (err: any) {
    return {
      rows: [],
      audit: createEmptyAudit(),
      errors: [`Failed to parse Excel file: ${err.message || 'Corrupted or unreadable format'}`]
    };
  }
}

/**
 * Re-validates a single MemberRow after UI edits (e.g. Gender or Disability dropdown change)
 */
export function revalidateMemberRows(rows: MemberRow[]): MemberRow[] {
  const seenIds = new Map<string, number>();

  return rows.map((row, idx) => {
    const rowNumber = idx + 1;
    const issues: Array<{ field: string; message: string; severity: IssueSeverity }> = [];

    if (!row.firstName) {
      issues.push({ field: 'FirstName', message: 'FirstName is required by CDMIS.', severity: 'CRITICAL' });
    }
    if (!row.lastName) {
      issues.push({ field: 'LastName', message: 'LastName is required by CDMIS.', severity: 'CRITICAL' });
    }

    const idCheck = validateKenyanId(row.identityNumber);
    if (!idCheck.isValid && idCheck.message) {
      issues.push({ field: 'IdentityNumber', message: idCheck.message, severity: idCheck.severity || 'CRITICAL' });
    } else if (idCheck.cleanId) {
      if (seenIds.has(idCheck.cleanId)) {
        issues.push({
          field: 'IdentityNumber',
          message: `Duplicate ID Number "${idCheck.cleanId}" already registered in row ${seenIds.get(idCheck.cleanId)}.`,
          severity: 'CRITICAL'
        });
      } else {
        seenIds.set(idCheck.cleanId, rowNumber);
      }
    }

    const mobileCheck = normalizeKenyanMobile(row.mobile);
    if (!mobileCheck.isValid && mobileCheck.message) {
      issues.push({ field: 'Mobile', message: mobileCheck.message, severity: mobileCheck.severity || 'CRITICAL' });
    }

    const gender = normalizeGender(row.gender);
    if (!['Male', 'Female'].includes(gender)) {
      issues.push({
        field: 'Gender',
        message: 'Gender must be selected as Male or Female.',
        severity: 'MINOR'
      });
    }

    const hasCritical = issues.some(i => i.severity === 'CRITICAL');
    const hasMinor = issues.some(i => i.severity === 'MINOR');

    return {
      ...row,
      rowNumber,
      gender,
      disability: normalizeDisability(row.disability),
      normalizedMobile: mobileCheck.normalized,
      isMobileValid: mobileCheck.isValid,
      isIdValid: idCheck.isValid,
      issues,
      status: hasCritical ? 'INVALID' : hasMinor ? 'WARNING' : 'VALID'
    };
  });
}

/**
 * Compiles statistical audit for member list
 */
export function compileMemberListAudit(rows: MemberRow[]): MemberListAudit {
  const totalMembers = rows.length;
  const validMembersCount = rows.filter(r => r.status === 'VALID').length;
  const warningMembersCount = rows.filter(r => r.status === 'WARNING').length;
  const invalidMembersCount = rows.filter(r => r.status === 'INVALID').length;

  let maleCount = 0;
  let femaleCount = 0;
  let pwdCount = 0;

  rows.forEach(r => {
    const g = normalizeGender(r.gender);
    if (g === 'Male') maleCount++;
    else if (g === 'Female') femaleCount++;

    const dis = (r.disability || '').toLowerCase().trim();
    if (dis && dis !== 'no' && dis !== 'none' && dis !== 'nil' && dis !== '-') {
      pwdCount++;
    }
  });

  const genderRatioFemalePercentage = totalMembers > 0 ? Math.round((femaleCount / totalMembers) * 100) : 0;
  const pwdPercentage = totalMembers > 0 ? Math.round((pwdCount / totalMembers) * 100) : 0;

  const maleRatio = totalMembers > 0 ? maleCount / totalMembers : 0;
  const femaleRatio = totalMembers > 0 ? femaleCount / totalMembers : 0;
  const twoThirdsGenderRuleCompliant = totalMembers >= 3 ? (maleRatio <= 0.67 && femaleRatio <= 0.67) : true;

  const uniqueRoles = Array.from(new Set(rows.map(r => r.memberRole).filter(Boolean)));

  const chairperson = rows.find(r => /chair/i.test(r.memberRole) && !/vice/i.test(r.memberRole));
  const secretary = rows.find(r => /sec/i.test(r.memberRole) && !/vice/i.test(r.memberRole));
  const treasurer = rows.find(r => /treas/i.test(r.memberRole));

  const hasDesignatedSignatories = Boolean(chairperson && secretary && treasurer);

  let cdmisScore = 100;
  if (totalMembers === 0) cdmisScore = 0;
  else {
    const errorPenalty = (invalidMembersCount / totalMembers) * 50;
    const warnPenalty = (warningMembersCount / totalMembers) * 20;
    const signatoriesPenalty = hasDesignatedSignatories ? 0 : 20;
    cdmisScore = Math.max(0, Math.round(100 - errorPenalty - warnPenalty - signatoriesPenalty));
  }

  return {
    totalMembers,
    validMembersCount,
    warningMembersCount,
    invalidMembersCount,
    maleCount,
    femaleCount,
    genderRatioFemalePercentage,
    twoThirdsGenderRuleCompliant,
    pwdCount,
    pwdPercentage,
    uniqueRoles,
    hasDesignatedSignatories,
    officials: {
      chairperson,
      secretary,
      treasurer
    },
    cdmisScore,
    rows
  };
}

export function createEmptyAudit(): MemberListAudit {
  return {
    totalMembers: 0,
    validMembersCount: 0,
    warningMembersCount: 0,
    invalidMembersCount: 0,
    maleCount: 0,
    femaleCount: 0,
    genderRatioFemalePercentage: 0,
    twoThirdsGenderRuleCompliant: true,
    pwdCount: 0,
    pwdPercentage: 0,
    uniqueRoles: [],
    hasDesignatedSignatories: false,
    officials: {},
    cdmisScore: 0,
    rows: []
  };
}

/**
 * Helper: Builds a strict 9-column CDMIS Excel workbook using ExcelJS
 * with native Excel dropdown arrows for Gender (Male/Female) and Disability.
 */
async function buildStrictCdmisWorkbook(
  rows: Array<{
    FirstName: string;
    MiddleName: string;
    LastName: string;
    IdentityNumber: string;
    MemberRole: string;
    Gender: string;
    Disability: string;
    'Group Email': string;
    Mobile: string;
  }>,
  sheetName: string,
  auditRemarksRows?: Array<{ Row: number; Member: string; Remarks: string }>
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Community Groups Document Verification';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(sheetName);

  // Strict 9 columns exactly matching the CDMIS template
  sheet.columns = [
    { header: 'FirstName', key: 'FirstName', width: 16 },
    { header: 'MiddleName', key: 'MiddleName', width: 16 },
    { header: 'LastName', key: 'LastName', width: 18 },
    { header: 'IdentityNumber', key: 'IdentityNumber', width: 18 },
    { header: 'MemberRole', key: 'MemberRole', width: 20 },
    { header: 'Gender', key: 'Gender', width: 14 },
    { header: 'Disability', key: 'Disability', width: 18 },
    { header: 'Group Email', key: 'Group Email', width: 28 },
    { header: 'Mobile', key: 'Mobile', width: 18 }
  ];

  // Style header row (official green #0B4619 with white bold text)
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0B4619' }
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'left' };
  headerRow.height = 22;

  // Populate data rows
  rows.forEach((r) => {
    const added = sheet.addRow(r);
    // Preserve text format on IdentityNumber and Mobile so leading zeros / 254 digits don't turn into scientific notation
    added.getCell(4).numFmt = '@';
    added.getCell(9).numFmt = '@';
  });

  // Apply Native Excel Dropdown Arrows on Gender (Col F / col 6) and Disability (Col G / col 7)
  // Applied up to row 250 so officers can add additional members with the same dropdowns
  const genderFormula = `"${CDMIS_GENDER_OPTIONS.join(',')}"`;
  const disabilityFormula = `"${CDMIS_DISABILITY_OPTIONS.join(',')}"`;
  const maxDropdownRows = Math.max(250, rows.length + 50);

  for (let rowIdx = 2; rowIdx <= maxDropdownRows; rowIdx++) {
    const genderCell = sheet.getCell(rowIdx, 6); // Column F: Gender
    genderCell.dataValidation = {
      type: 'list',
      allowBlank: false,
      formulae: [genderFormula],
      showErrorMessage: true,
      errorStyle: 'stop',
      errorTitle: 'Invalid Gender Selection',
      error: 'Please select either Male or Female from the dropdown arrow.'
    };

    const disabilityCell = sheet.getCell(rowIdx, 7); // Column G: Disability
    disabilityCell.dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [disabilityFormula],
      showErrorMessage: true,
      errorStyle: 'warning',
      errorTitle: 'Disability Category',
      error: 'Select a disability status from the CDMIS dropdown list.'
    };
  }

  // Add secondary Audit Remarks worksheet if provided (keeps Sheet 1 strictly 9 CDMIS columns)
  if (auditRemarksRows && auditRemarksRows.length > 0) {
    const remarksSheet = workbook.addWorksheet('Compliance_Audit_Remarks');
    remarksSheet.columns = [
      { header: 'Row #', key: 'Row', width: 10 },
      { header: 'Member Name', key: 'Member', width: 30 },
      { header: 'Compliance Audit Remarks', key: 'Remarks', width: 65 }
    ];
    const rHeader = remarksSheet.getRow(1);
    rHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    rHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B4619' } };
    auditRemarksRows.forEach(item => remarksSheet.addRow(item));
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}

/**
 * Generates cleaned, strict CDMIS-compliant Excel file buffer from member rows
 * Includes native Excel dropdown arrows for Gender (Male/Female) and Disability.
 */
export async function generateCleanedCdmisExcel(rows: MemberRow[], _groupName: string): Promise<Uint8Array> {
  const excelData = rows.map(r => ({
    FirstName: r.firstName,
    MiddleName: r.middleName || '',
    LastName: r.lastName,
    IdentityNumber: String(r.identityNumber || ''),
    MemberRole: r.memberRole,
    Gender: normalizeGender(r.gender) === 'Female' ? 'Female' : normalizeGender(r.gender) === 'Male' ? 'Male' : 'Female',
    Disability: normalizeDisability(r.disability),
    'Group Email': r.groupEmail || '',
    Mobile: String(r.normalizedMobile || r.mobile || '')
  }));

  const remarksData = rows.map(r => ({
    Row: r.rowNumber,
    Member: r.fullName,
    Remarks: r.issues.length > 0 ? r.issues.map(i => i.message).join('; ') : 'VERIFIED COMPLIANT'
  }));

  return buildStrictCdmisWorkbook(excelData, 'CDMIS_Registered_Members', remarksData);
}

/**
 * Generates an empty CDMIS Excel template with strict official columns
 * and native dropdown arrows for Gender (Male / Female) and Disability.
 */
export async function generateEmptyCdmisTemplate(): Promise<Uint8Array> {
  const sampleRows = [
    {
      FirstName: 'Amani',
      MiddleName: 'Baraka',
      LastName: 'Nzaro',
      IdentityNumber: '32812234',
      MemberRole: 'Chairperson',
      Gender: 'Male',
      Disability: 'No',
      'Group Email': 'info.group@domain.com',
      Mobile: '254743715942'
    },
    {
      FirstName: 'Zawadi',
      MiddleName: 'Mohamed',
      LastName: 'Omari',
      IdentityNumber: '31766001',
      MemberRole: 'Treasurer',
      Gender: 'Female',
      Disability: 'No',
      'Group Email': 'info.group@domain.com',
      Mobile: '254729325607'
    },
    {
      FirstName: 'Baraka',
      MiddleName: 'Rashid',
      LastName: 'Mwamba',
      IdentityNumber: '32173665',
      MemberRole: 'Secretary',
      Gender: 'Male',
      Disability: 'No',
      'Group Email': 'info.group@domain.com',
      Mobile: '254708798255'
    }
  ];

  // Keep CDMIS_COLUMN_HEADERS referenced
  void CDMIS_COLUMN_HEADERS;
  return buildStrictCdmisWorkbook(sampleRows, 'CDMIS_Template');
}
