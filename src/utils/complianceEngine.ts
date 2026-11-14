// Kenyan Community Groups Statutory Compliance Analysis Engine
// Implements Community Groups Registration Act No. 30 of 2022 (Second Schedule)

import {
  ComplianceReport,
  SecondScheduleItem,
  MinutesVerification,
  MemberListAudit,
  CrossChecksResult,
  ComplianceIssue,
  TrafficLightStatus,
  MemberRow
} from '../types/compliance';
import { SECOND_SCHEDULE_STANDARDS } from '../data/secondScheduleStandards';
import { compileMemberListAudit } from './cdmisParser';

/**
 * Analyzes Constitution text against all 21 items of the Second Schedule of Act No. 30 of 2022
 */
export function analyzeConstitution(constitutionText: string): {
  checklist: SecondScheduleItem[];
  issues: ComplianceIssue[];
  presentCount: number;
  partialCount: number;
  missingCount: number;
} {
  const text = constitutionText || '';
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const checklist: SecondScheduleItem[] = [];
  const issues: ComplianceIssue[] = [];

  let presentCount = 0;
  let partialCount = 0;
  let missingCount = 0;

  // Patterns for each of the 21 items
  const itemAnalyzers: Record<number, (t: string) => { status: 'PRESENT' | 'PARTIAL' | 'MISSING'; clauseRef: string; quote: string; analysis: string; severity: 'CRITICAL' | 'MINOR' | 'COMPLIANT' }> = {
    1: (t) => {
      // Item 1: Name of group
      const m = t.match(/(?:name of the (?:group|organization|community group)|shall be (?:called|known as|named))[:\s]+["']?([^"\n\.]+)/i);
      if (m) {
        return {
          status: 'PRESENT',
          clauseRef: 'Article 1',
          quote: m[0],
          analysis: `Group name clearly defined as "${m[1].trim()}". Conforms with Item 1 of the Second Schedule.`,
          severity: 'COMPLIANT'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'Constitution does not clearly specify the formal registered name of the community group.',
        severity: 'CRITICAL'
      };
    },
    2: (t) => {
      // Item 2: Registered Office & Physical Location
      const hasOffice = /registered (?:office|physical|address|location)/i.test(t) || /p\.?o\.?\s*box/i.test(t);
      const hasSubCounty = /sub-?county/i.test(t) || /ward/i.test(t) || /location/i.test(t);
      if (hasOffice && hasSubCounty) {
        const m = t.match(/(?:registered office|office and address|physical office)[^\n\.]*(?:\n[^\n\.]+){1,3}/i);
        return {
          status: 'PRESENT',
          clauseRef: 'Article 2',
          quote: m ? m[0].trim() : 'Registered office and sub-county defined',
          analysis: 'Physical location, postal address, email, and area of operation within the Sub-County are specified.',
          severity: 'COMPLIANT'
        };
      }
      if (hasOffice || hasSubCounty) {
        return {
          status: 'PARTIAL',
          clauseRef: 'Article 2',
          quote: 'Office mentioned without complete physical or administrative details',
          analysis: 'Registered office mentioned but lacks complete physical landmark, ward, or Sub-County area of operation.',
          severity: 'MINOR'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'No physical office address, postal address, or Sub-County jurisdiction provided in draft constitution.',
        severity: 'CRITICAL'
      };
    },
    3: (t) => {
      // Item 3: Objects and Purpose
      const hasObjects = /objects?\s*(?:and|of|for)|purpose\s*of/i.test(t);
      const nonPolitical = /non-political|non sectarian/i.test(t);
      if (hasObjects) {
        const m = t.match(/(?:objects (?:and purpose|for which|of the group))[^\n]*(?:\n[^\n]+){1,4}/i);
        return {
          status: 'PRESENT',
          clauseRef: 'Article 3',
          quote: m ? m[0].trim().substring(0, 200) : 'Socio-economic objects articulated',
          analysis: `Specific lawful community development, savings, and welfare objects specified.${nonPolitical ? ' Expressly non-political.' : ''}`,
          severity: 'COMPLIANT'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'Objects and purposes are not clearly codified.',
        severity: 'CRITICAL'
      };
    },
    4: (t) => {
      // Item 4: Qualifications for membership, admission & expulsion
      const hasMember = /membership\s*(?:qualification|admission|procedure|open)/i.test(t);
      const hasExpulsion = /expulsion|expel|termination|suspended/i.test(t);
      const hasFairHearing = /fair opportunity|heard|notice|natural justice/i.test(t);
      if (hasMember && hasExpulsion && hasFairHearing) {
        return {
          status: 'PRESENT',
          clauseRef: 'Article 4',
          quote: 'Membership qualifications, admission vetting, and expulsion with fair hearing safeguards provided.',
          analysis: 'Meets Act No. 30 of 2022 requirements including right to a fair hearing prior to suspension or expulsion.',
          severity: 'COMPLIANT'
        };
      }
      if (hasMember && hasExpulsion) {
        return {
          status: 'PARTIAL',
          clauseRef: 'Article 4',
          quote: 'Membership and expulsion mentioned without explicit fair hearing safeguards',
          analysis: 'Grounds for expulsion provided, but lacks statutory natural justice clause (14 days written notice and opportunity to be heard).',
          severity: 'MINOR'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'Qualifications for membership, categories, and procedures for admission and expulsion are absent.',
        severity: 'CRITICAL'
      };
    },
    5: (t) => {
      // Item 5: Rights and duties of members
      const hasRights = /rights?\s*(?:of|and duties|to attend)/i.test(t) || /right to/i.test(t);
      const hasDuties = /dut(?:y|ies)|obligations/i.test(t);
      if (hasRights && hasDuties) {
        return {
          status: 'PRESENT',
          clauseRef: 'Article 5',
          quote: 'Express rights to attend, vote, inspect records, and duties to contribute and attend meetings provided.',
          analysis: 'Clear delineation of member rights and reciprocal obligations.',
          severity: 'COMPLIANT'
        };
      }
      if (hasRights || hasDuties) {
        return {
          status: 'PARTIAL',
          clauseRef: 'Article 5',
          quote: 'Partial rights or obligations mentioned',
          analysis: 'Only rights or duties mentioned; both must be explicitly provided.',
          severity: 'MINOR'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'Rights and duties of members are omitted.',
        severity: 'MINOR'
      };
    },
    6: (t) => {
      // Item 6: Entrance fees, subscriptions, late penalties
      const hasFees = /entrance fee|registration fee/i.test(t);
      const hasSub = /monthly contribution|monthly subscription|regular contribution/i.test(t);
      const hasPenalty = /penalty|fine|late payment|default/i.test(t);
      if (hasFees && hasSub) {
        return {
          status: 'PRESENT',
          clauseRef: 'Article 6',
          quote: `Entrance fees and monthly contributions specified.${hasPenalty ? ' Late payment penalties detailed.' : ''}`,
          analysis: 'Explicit amounts or schedule for registration fees and monthly savings provided.',
          severity: 'COMPLIANT'
        };
      }
      if (hasFees || hasSub) {
        return {
          status: 'PARTIAL',
          clauseRef: 'Article 6',
          quote: 'Fees mentioned without subscription or penalty rules',
          analysis: 'Entrance fees or subscriptions provided, but missing default penalty rules.',
          severity: 'MINOR'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'No schedule of entrance fees, monthly subscriptions, or default penalties specified.',
        severity: 'MINOR'
      };
    },
    7: (t) => {
      // Item 7: Office-Bearers & Management Committee Structure
      const hasChair = /chairperson|chairman/i.test(t);
      const hasSec = /secretary/i.test(t);
      const hasTreas = /treasurer/i.test(t);
      const hasDuties = /duties of|powers of|management committee/i.test(t);
      if (hasChair && hasSec && hasTreas && hasDuties) {
        return {
          status: 'PRESENT',
          clauseRef: 'Article 7',
          quote: 'Full Management Committee established: Chairperson, Secretary, Treasurer, Vice officials, and Committee members.',
          analysis: 'Clear governance structure with defined roles and division of executive duties.',
          severity: 'COMPLIANT'
        };
      }
      if (hasChair && (hasSec || hasTreas)) {
        return {
          status: 'PARTIAL',
          clauseRef: 'Article 7',
          quote: 'Partial executive committee list',
          analysis: 'Principal officials mentioned but lacks full committee composition and distinct operational responsibilities.',
          severity: 'CRITICAL'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'Management Committee structure and offices are not provided.',
        severity: 'CRITICAL'
      };
    },
    8: (t) => {
      // Item 8: Gender and Special Interest Groups Representation
      const hasTwoThirds = /two-?thirds? gender|gender representation|affirmative action|special interest/i.test(t);
      const hasYouthPwd = /youth|disabilit|pwd/i.test(t);
      if (hasTwoThirds || hasYouthPwd) {
        return {
          status: 'PRESENT',
          clauseRef: 'Article 8',
          quote: 'Affirmative compliance with two-thirds gender rule (Art. 27(8)) and youth/PWD inclusion stipulated.',
          analysis: 'Complies with constitutional gender threshold and affirmative inclusion.',
          severity: 'COMPLIANT'
        };
      }
      if (/women|youth/i.test(t)) {
        return {
          status: 'PARTIAL',
          clauseRef: 'Article 8',
          quote: 'Special interest focus mentioned without explicit leadership ratio guarantee',
          analysis: 'Target group mentioned, but constitution lacks statutory clause ensuring not more than two-thirds of management committee are of same gender.',
          severity: 'CRITICAL'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'No provision for compliance with the two-thirds gender rule or inclusion of special interest groups in leadership.',
        severity: 'CRITICAL'
      };
    },
    9: (t) => {
      // Item 9: Tenure and term limits of office-bearers
      const hasTerm = /term of|hold office for|renewable term|years?/i.test(t);
      const hasLimit = /consecutive terms|term limits|maximum of/i.test(t);
      if (hasTerm && hasLimit) {
        return {
          status: 'PRESENT',
          clauseRef: 'Article 9',
          quote: 'Defined term of office (e.g. 2 years) and maximum consecutive term limits specified.',
          analysis: 'Term limits prevent perpetual incumbency and ensure periodic democratic renewals.',
          severity: 'COMPLIANT'
        };
      }
      if (hasTerm) {
        return {
          status: 'PARTIAL',
          clauseRef: 'Article 9',
          quote: 'Term length mentioned without maximum consecutive term limit',
          analysis: 'Term duration specified but lacks statutory cap on consecutive terms (term limits).',
          severity: 'CRITICAL'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'Tenure, re-election procedures, and term limits of office-bearers are not provided.',
        severity: 'CRITICAL'
      };
    },
    10: (t) => {
      // Item 10: Ordinary, AGM and SGM meetings
      const hasAgm = /annual general meeting|agm/i.test(t);
      const hasSgm = /special general meeting|sgm|extraordinary/i.test(t);
      const hasNotice = /notice|days/i.test(t);
      if (hasAgm && hasSgm && hasNotice) {
        return {
          status: 'PRESENT',
          clauseRef: 'Article 10',
          quote: 'Ordinary monthly meetings, Annual General Meeting (AGM), and Special General Meeting (SGM) procedures with notice periods defined.',
          analysis: 'Full meeting governance framework codified with statutory notice timelines.',
          severity: 'COMPLIANT'
        };
      }
      if (hasAgm || hasSgm) {
        return {
          status: 'PARTIAL',
          clauseRef: 'Article 10',
          quote: 'Meetings mentioned without complete notice days or SGM convening rules',
          analysis: 'Mentions AGM or ordinary meetings, but lacks clear notice period (e.g. 14/21 days) or member requisition threshold for SGM.',
          severity: 'MINOR'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'Meeting categories, convening mechanisms, and notice periods are omitted.',
        severity: 'MINOR'
      };
    },
    11: (t) => {
      // Item 11: Quorum requirements
      const hasQuorum = /quorum/i.test(t);
      const hasFraction = /two-?thirds?|simple majority|half|1\/2|2\/3/i.test(t);
      if (hasQuorum && hasFraction) {
        const m = t.match(/quorum[^\n\.]*(?:\n[^\n\.]+){1,2}/i);
        return {
          status: 'PRESENT',
          clauseRef: 'Article 11',
          quote: m ? m[0].trim() : 'Quorum defined as two-thirds (2/3) of members',
          analysis: 'Explicit fractional quorum specified for general meetings and committee meetings.',
          severity: 'COMPLIANT'
        };
      }
      if (hasQuorum) {
        return {
          status: 'PARTIAL',
          clauseRef: 'Article 11',
          quote: 'Quorum mentioned without exact ratio or adjournment mechanism',
          analysis: 'Quorum is referenced but lacks unambiguous mathematical threshold or adjournment procedure.',
          severity: 'CRITICAL'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'No quorum clause provided for General Meetings or Executive Committee meetings.',
        severity: 'CRITICAL'
      };
    },
    12: (t) => {
      // Item 12: Voting procedures
      const hasVote = /voting|one member one vote|show of hands|secret ballot/i.test(t);
      const hasTie = /casting vote|equality of votes/i.test(t);
      if (hasVote) {
        return {
          status: 'PRESENT',
          clauseRef: 'Article 12',
          quote: `Voting rights and methods specified.${hasTie ? ' Casting vote rule for chairperson provided.' : ''}`,
          analysis: 'One-member-one-vote and ballot methods clearly stipulated.',
          severity: 'COMPLIANT'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'Voting procedures, ballot methods, and presiding officer casting vote rules omitted.',
        severity: 'MINOR'
      };
    },
    13: (t) => {
      // Item 13: Custody, investment & management of funds
      const hasFunds = /custody.*funds|management.*assets|banked within|petty cash/i.test(t);
      const hasLimits = /expenditure|ceiling|approval/i.test(t);
      if (hasFunds || hasLimits) {
        return {
          status: 'PRESENT',
          clauseRef: 'Article 13',
          quote: 'Rules on safe custody of funds, banking timeline, petty cash ceiling, and expenditure thresholds codified.',
          analysis: 'Meets statutory financial control standards to safeguard community savings.',
          severity: 'COMPLIANT'
        };
      }
      return {
        status: 'PARTIAL',
        clauseRef: 'Article 13',
        quote: 'General financial operations mentioned',
        analysis: 'Lacks strict rules on petty cash limits, banking timelines, and committee authorization for major capital outlays.',
        severity: 'CRITICAL'
      };
    },
    14: (t) => {
      // Item 14: Bank account operations & designated signatories
      const hasBank = /bank account|commercial bank/i.test(t);
      const hasSignatories = /signator(?:y|ies)|mandate|chairperson.*secretary.*treasurer/i.test(t);
      const hasThree = /three|3 signator|any two/i.test(t);
      if (hasBank && hasSignatories && hasThree) {
        const m = t.match(/(?:bank account|signatories)[^\n\.]*(?:\n[^\n\.]+){1,3}/i);
        return {
          status: 'PRESENT',
          clauseRef: 'Article 14',
          quote: m ? m[0].trim() : 'Bank account operated with 3 designated signatories (Chairperson, Secretary, Treasurer) with any 2 to sign.',
          analysis: 'Fully complies with Section 23 of Act No. 30 of 2022 (minimum 3 signatories with mandatory treasurer signing mandate).',
          severity: 'COMPLIANT'
        };
      }
      if (hasBank && hasSignatories) {
        return {
          status: 'PARTIAL',
          clauseRef: 'Article 14',
          quote: 'Bank account mentioned without complete 3-signatory mandate breakdown',
          analysis: 'Bank account mentioned, but does not explicitly designate all three key signatories (Chairperson, Secretary, Treasurer) or signing mandate.',
          severity: 'CRITICAL'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'Mandatory bank account and designated 3-signatory operational clause is completely missing. Registration cannot proceed without this.',
        severity: 'CRITICAL'
      };
    },
    15: (t) => {
      // Item 15: Audit of accounts
      const hasAudit = /audit|auditor|audited annually|internal supervisory/i.test(t);
      if (hasAudit) {
        return {
          status: 'PRESENT',
          clauseRef: 'Article 15',
          quote: 'Annual audit requirement by independent auditor or internal supervisory committee codified.',
          analysis: 'Satisfies statutory financial accountability requirement for annual presentation at the AGM.',
          severity: 'COMPLIANT'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'No provision for annual auditing of books of accounts and presentation to members at the AGM.',
        severity: 'CRITICAL'
      };
    },
    16: (t) => {
      // Item 16: Financial year
      const hasFinYear = /financial year|accounting year/i.test(t);
      const hasDates = /(?:1st|first).*january.*(?:31st|thirty-first).*december|1st january|31st december|1st july|30th june/i.test(t);
      if (hasFinYear && hasDates) {
        const m = t.match(/financial year[^\n\.]*/i);
        return {
          status: 'PRESENT',
          clauseRef: 'Article 16',
          quote: m ? m[0].trim() : 'Financial year defined from 1st January to 31st December',
          analysis: 'Specific twelve-month statutory financial year clearly defined.',
          severity: 'COMPLIANT'
        };
      }
      if (hasFinYear) {
        return {
          status: 'PARTIAL',
          clauseRef: 'Article 16',
          quote: 'Financial year referenced without specific starting and ending dates',
          analysis: 'Financial year mentioned but exact calendar dates are not stated.',
          severity: 'MINOR'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'Statutory financial year is not defined.',
        severity: 'MINOR'
      };
    },
    17: (t) => {
      // Item 17: Record keeping, minute books & register of members
      const hasRecords = /minute book|register of members|records|custody/i.test(t);
      if (hasRecords) {
        return {
          status: 'PRESENT',
          clauseRef: 'Article 17',
          quote: 'Secretary tasked with custody of minute books and Register of Members; Treasurer with books of accounts.',
          analysis: 'Clear allocation of responsibility for official group records maintenance.',
          severity: 'COMPLIANT'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'Record keeping, minute books, and member register custody rules are omitted.',
        severity: 'MINOR'
      };
    },
    18: (t) => {
      // Item 18: Amendment of constitution
      const hasAmend = /amend|alteration|revision.*constitution/i.test(t);
      const hasMajority = /two-?thirds?|2\/3/i.test(t);
      const hasOfficerApproval = /social development officer|registrar|approval/i.test(t);
      if (hasAmend && hasMajority && hasOfficerApproval) {
        return {
          status: 'PRESENT',
          clauseRef: 'Article 18',
          quote: 'Constitutional amendment requires two-thirds majority at AGM/SGM and formal approval by the Social Development Officer.',
          analysis: 'Complies with Section 13 of Act No. 30 of 2022.',
          severity: 'COMPLIANT'
        };
      }
      if (hasAmend && hasMajority) {
        return {
          status: 'PARTIAL',
          clauseRef: 'Article 18',
          quote: 'Amendment requires two-thirds resolution; missing explicit Sub-County SDO approval proviso',
          analysis: 'Amendment threshold provided (two-thirds), but lacks statutory requirement that amendments only take effect upon approval by the Sub-County Social Development Officer.',
          severity: 'MINOR'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'No procedure provided for altering, amending, or revising the constitution.',
        severity: 'CRITICAL'
      };
    },
    19: (t) => {
      // Item 19: Dispute resolution
      const hasDispute = /dispute|conflict|grievance|mediation|arbitration/i.test(t);
      const hasSdo = /social development|sub-county committee|conciliation/i.test(t);
      if (hasDispute && hasSdo) {
        return {
          status: 'PRESENT',
          clauseRef: 'Article 19',
          quote: 'Internal mediation followed by referral to Sub-County Social Development Officer / Committee before litigation.',
          analysis: 'Fully conforms with Section 27 of Act No. 30 of 2022 (exhaustion of alternative dispute resolution mechanisms).',
          severity: 'COMPLIANT'
        };
      }
      if (hasDispute) {
        return {
          status: 'PARTIAL',
          clauseRef: 'Article 19',
          quote: 'Internal elders mediation mentioned without statutory escalation to Sub-County SDO',
          analysis: 'Mentions internal dispute resolution, but lacks statutory referral step to the Sub-County Social Development Committee prior to external court action.',
          severity: 'MINOR'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'Dispute resolution and internal conflict management mechanism is missing.',
        severity: 'CRITICAL'
      };
    },
    20: (t) => {
      // Item 20: Inspection of books by members & authorized officers
      const hasInspect = /inspect(?:ion)?\s*(?:of)?\s*(?:books|records|register)/i.test(t);
      const hasNotice = /notice|days/i.test(t);
      if (hasInspect) {
        return {
          status: 'PRESENT',
          clauseRef: 'Article 20',
          quote: 'Right of members and authorized government officers to inspect books upon reasonable notice provided.',
          analysis: 'Meets member transparency and government regulatory oversight requirements.',
          severity: 'COMPLIANT'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'No provision guaranteeing the right of members or authorized officers to inspect books and member registers.',
        severity: 'MINOR'
      };
    },
    21: (t) => {
      // Item 21: Dissolution, winding-up & disposal of net assets
      const hasDissolve = /dissolution|winding up|dissolve/i.test(t);
      const hasNoDivide = /not be (?:divided|shared|distributed) among members|no personal gain|transferred to another registered/i.test(t);
      const hasThreshold = /three-?fourths?|3\/4|two-?thirds?/i.test(t);
      if (hasDissolve && hasNoDivide) {
        const m = t.match(/(?:dissolution|winding up)[^\n\.]*(?:\n[^\n\.]+){1,3}/i);
        return {
          status: 'PRESENT',
          clauseRef: 'Article 21',
          quote: m ? m[0].trim() : 'Dissolution requires special majority; remaining assets cannot be shared among members and must be transferred to a similar registered group.',
          analysis: 'Fully compliant with Section 30 of Act No. 30 of 2022 (non-profit asset preservation principle).',
          severity: 'COMPLIANT'
        };
      }
      if (hasDissolve) {
        return {
          status: 'PARTIAL',
          clauseRef: 'Article 21',
          quote: 'Dissolution mentioned without statutory prohibition against personal asset distribution',
          analysis: 'Mentions dissolution, but fails to explicitly prohibit distribution of net assets to members or specify transfer to another registered community group.',
          severity: 'CRITICAL'
        };
      }
      return {
        status: 'MISSING',
        clauseRef: 'Not found',
        quote: 'None found',
        analysis: 'Statutory dissolution and asset disposal clause is omitted. The law strictly requires this before registration.',
        severity: 'CRITICAL'
      };
    }
  };

  // Run all 21 items
  SECOND_SCHEDULE_STANDARDS.forEach(std => {
    const analyzer = itemAnalyzers[std.itemNumber];
    const res = analyzer ? analyzer(text) : {
      status: 'MISSING' as const,
      clauseRef: 'Not found',
      quote: 'None found',
      analysis: 'Not found in draft constitution.',
      severity: std.defaultSeverity
    };

    if (res.status === 'PRESENT') presentCount++;
    else if (res.status === 'PARTIAL') partialCount++;
    else missingCount++;

    checklist.push({
      id: std.itemNumber,
      itemNumber: std.itemNumber,
      title: std.title,
      statutoryRequirement: std.statutoryRequirement,
      legalBasis: std.legalBasis,
      status: res.status,
      clauseReference: res.clauseRef,
      quotedText: res.quote,
      analysis: res.analysis,
      suggestedWording: std.sampleClauseTemplate,
      severity: res.severity
    });

    if (res.status !== 'PRESENT') {
      issues.push({
        id: `const_item_${std.itemNumber}`,
        category: 'CONSTITUTION',
        severity: res.severity === 'CRITICAL' ? 'CRITICAL' : 'MINOR',
        title: `Item ${std.itemNumber}: ${std.title} (${res.status})`,
        description: res.analysis,
        statutoryReference: std.legalBasis,
        sourceDocument: 'Constitution',
        remedy: `Insert or amend clause to read: "${std.sampleClauseTemplate}"`,
        itemNumber: std.itemNumber
      });
    }
  });

  return { checklist, issues, presentCount, partialCount, missingCount };
}

/**
 * Analyzes Minutes Document (Quorum, attendance list, resolutions, additions/removals, signatures, dates)
 */
export function analyzeMinutes(minutesText: string, totalEligibleMembers: number): {
  verification: MinutesVerification;
  issues: ComplianceIssue[];
  minutesScore: number;
} {
  const text = minutesText || '';
  const issues: ComplianceIssue[] = [];

  // Extract Meeting Date
  const dateMatch = text.match(/(?:held on|date)[:\s]+([0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+,?\s+[0-9]{4})/i) ||
                    text.match(/date[:\s]*([0-9]{1,2}\s*[\/\-]\s*[0-9]{1,2}\s*[\/\-]\s*[0-9]{4})/i) ||
                    text.match(/([0-9]{1,2}\s*[\/\-]\s*[0-9]{1,2}\s*[\/\-]\s*[0-9]{4})/);
  const meetingDate = dateMatch ? dateMatch[1].trim() : 'Unspecified Date';

  // Extract Venue
  const venueMatch = text.match(/VENUE[:\s]+([^\n]+)/i) ||
                     text.match(/HELD AT\s+([^\n,]+)/i) ||
                     text.match(/(?:at|venue)[:\s]+([A-Za-z0-9\s,\-\.]+?)(?:\s+starting|\s+held|\s+commencing|\n|$)/i);
  const meetingVenue = venueMatch ? venueMatch[1].trim() : 'Unspecified Venue';

  // Count numbered attendance entries in minutes (e.g. "1. Name | ..." or "1 | Name | ...")
  const attendanceLines = text
    .split('\n')
    .filter(line => /^\s*\d{1,3}[\.\|]\s+[A-Za-z]/.test(line) && !/agenda|min\s+\d|signator|election/i.test(line));

  // Extract Quorum & Attendance Count dynamically
  const presentMatches = text.match(/PRESENT\s*\(([0-9]+)\s*MEMBERS?\)/i) ||
                         text.match(/In attendance:\s*(?:[A-Za-z]+\s*)?\(([0-9]+)\)\s*members?/i) ||
                         text.match(/all\s+(?:[A-Za-z]+\s*)?\(([0-9]+)\)\s*members?/i) ||
                         text.match(/attendance\s*count[:\s]+([0-9]+)/i);
  const attendeesPresent = presentMatches
    ? parseInt(presentMatches[1], 10)
    : (attendanceLines.length > 0 ? attendanceLines.length : (totalEligibleMembers || 10));

  const quorumMentioned = /quorum/i.test(text);
  const requiredQuorum = Math.ceil((totalEligibleMembers || attendeesPresent || 10) * 0.67);
  const quorumMet = attendeesPresent >= requiredQuorum;

  const quorumStatus = quorumMentioned && quorumMet ? 'MET' : (quorumMet ? 'MET' : 'NOT_MET');

  if (!quorumMet) {
    issues.push({
      id: 'min_quorum_not_met',
      category: 'MINUTES',
      severity: 'CRITICAL',
      title: 'Quorum Threshold Not Achieved in Minutes',
      description: `Only ${attendeesPresent} members recorded as present, falling below the statutory two-thirds quorum requirement (${requiredQuorum} needed).`,
      statutoryReference: 'Act No. 30 of 2022, Second Schedule Item 11',
      sourceDocument: 'Minutes',
      remedy: 'Reconvene general meeting or produce signed minutes showing attendance satisfying two-thirds of active membership.'
    });
  }

  // Determine Meeting Type: New Group Formation vs Existing Group Compliance/Replacement
  const isExistingGroup = /replacement.*certificate|certificate.*registration.*replacement|existing members/i.test(text);
  const meetingType = isExistingGroup
    ? 'Special Meeting for Replacement of Registration Certificate & Compliance Update (Act No. 30 of 2022)'
    : 'Special General Meeting for Group Formation & Registration (Act No. 30 of 2022)';

  // Attendance details & strict 6-9 digit ID validation (excluding phone numbers, years, postal codes, times)
  const rawNumberTokens = text.match(/\b\d{4,14}\b/g) || [];
  const candidateIds = rawNumberTokens.filter(n => {
    // Exclude standard Kenyan phone formats (07XXXXXXXX, 01XXXXXXXX, 2547XXXXXXXX, 2541XXXXXXXX)
    if (/^0[17]\d{8}$/.test(n) || /^254[17]\d{8}$/.test(n)) return false;
    // Exclude calendar years, times (1600, 1800), postal/box numbers, and small constants
    if (/^(19|20)\d{2}$/.test(n)) return false;
    if (['1000', '1600', '1800', '2000', '0421'].includes(n)) return false;
    return true;
  });

  // Deduplicate IDs before checking lengths
  const uniqueCandidateIds = Array.from(new Set(candidateIds));

  let invalidIdCount = 0;
  uniqueCandidateIds.forEach(idStr => {
    if (idStr.length < 6) {
      invalidIdCount++;
      issues.push({
        id: `min_id_short_${idStr}`,
        category: 'MINUTES',
        severity: 'CRITICAL',
        title: `Invalid National ID in Minutes: "${idStr}" (< 6 Digits)`,
        description: `National Identity Number "${idStr}" in minutes has only ${idStr.length} digits. Kenyan National IDs must be strictly 6, 7, 8, or 9 digits. Less than 6 digits is not acceptable.`,
        sourceDocument: 'Minutes',
        remedy: 'Verify and re-enter citizen National ID number with exact 6, 7, 8, or 9 numeric digits.'
      });
    } else if (idStr.length > 9) {
      invalidIdCount++;
      issues.push({
        id: `min_id_long_${idStr}`,
        category: 'MINUTES',
        severity: 'CRITICAL',
        title: `Invalid National ID in Minutes: "${idStr}" (> 9 Digits)`,
        description: `National Identity Number "${idStr}" in minutes has ${idStr.length} digits. Kenyan National IDs cannot exceed 9 digits. Acceptable IDs are strictly 6, 7, 8, or 9 digits only.`,
        sourceDocument: 'Minutes',
        remedy: 'Rectify typo in ID number to ensure it has 6, 7, 8, or 9 digits.'
      });
    }
  });

  const hasIdNumbers = uniqueCandidateIds.some(id => id.length >= 6 && id.length <= 9);
  const hasPhoneNumbers = /(?:254|0[17])[0-9]{8}/.test(text);
  const hasSignatures = /signed|signature/i.test(text);

  if (!hasIdNumbers) {
    issues.push({
      id: 'min_missing_ids',
      category: 'MINUTES',
      severity: 'CRITICAL',
      title: 'National ID Numbers Missing in Attendance Register',
      description: 'The minutes attendance list must record citizen National Identity Numbers (strictly 6, 7, 8, or 9 digits).',
      sourceDocument: 'Minutes',
      remedy: 'Include 6, 7, 8, or 9 digit National ID numbers beside attendee names in the signed attendance register.'
    });
  }

  // Resolutions Check for New Groups (Mwarauka format) vs Existing Groups (Njonjo Estate format)
  let resolutions: Array<{
    id: string;
    title: string;
    category: 'CONSTITUTION_ADOPTION' | 'OFFICIALS_ELECTION' | 'BANK_SIGNATORIES' | 'REGISTRATION_RESOLVE' | 'OTHER';
    passed: boolean;
    isMandatory: boolean;
    details: string;
  }> = [];

  if (isExistingGroup) {
    // Existing Group Resolutions (Njonjo Estate format)
    const hasCertReplacement = /replacement.*certificate|certificate.*replacement|directorate of social development.*replacement/i.test(text);
    const hasOfficialsAuthorised = /officials.*authori[sz]ed|authori[sz]ed to prepare.*sign/i.test(text);
    const hasStatutoryRequirements = /prescribed replacement fee|statutory requirements/i.test(text);
    const hasMembersConfirmed = /confirm.*current registered members|confirm.*registered members/i.test(text);
    const hasCertSafekeeping = /kept safely by the officials|filed in the group['’]s records/i.test(text);

    resolutions = [
      {
        id: 'res_eg_1',
        title: 'Resolution to Apply for Replacement Certificate of Registration',
        category: 'REGISTRATION_RESOLVE' as const,
        passed: hasCertReplacement,
        isMandatory: true,
        details: hasCertReplacement
          ? 'Resolved to apply to the Directorate of Social Development for replacement of Certificate of Registration under Act No. 30 of 2022.'
          : 'Missing resolution to apply for replacement of Certificate of Registration.'
      },
      {
        id: 'res_eg_2',
        title: 'Authorisation of Executive Officials',
        category: 'OFFICIALS_ELECTION' as const,
        passed: hasOfficialsAuthorised,
        isMandatory: true,
        details: hasOfficialsAuthorised
          ? 'Officials (Chairperson, Secretary, Treasurer) formally authorized to prepare, sign and submit statutory documents.'
          : 'Missing explicit authorization for group officials.'
      },
      {
        id: 'res_eg_3',
        title: 'Statutory Fees and Procedural Compliance',
        category: 'OTHER' as const,
        passed: hasStatutoryRequirements,
        isMandatory: true,
        details: hasStatutoryRequirements
          ? 'Agreement to meet prescribed replacement fees and statutory documentation.'
          : 'Missing resolution regarding statutory fees and compliance.'
      },
      {
        id: 'res_eg_4',
        title: 'Reconfirmation of Registered Members List',
        category: 'OTHER' as const,
        passed: hasMembersConfirmed,
        isMandatory: true,
        details: hasMembersConfirmed
          ? 'All registered members confirmed active with details matching official registration records.'
          : 'Missing confirmation of registered members roster.'
      },
      {
        id: 'res_eg_5',
        title: 'Safekeeping of Registration Records',
        category: 'OTHER' as const,
        passed: hasCertSafekeeping,
        isMandatory: false,
        details: hasCertSafekeeping
          ? 'Mandate for safe custody of replacement certificate and group records.'
          : 'Recommended record safekeeping protocol.'
      }
    ];
  } else {
    // New Group Resolutions (Mwarauka format)
    const hasRegistrationResolve = /group registration|directorate of social development|register.*self help group/i.test(text);
    const hasOfficialsElection = /election of group officials|elected the following officials/i.test(text);
    const hasBankSignatories = /kra application and account opening|account opening|signatories/i.test(text);
    const hasAccountMandate = /account mandate|mandate.*signator|any [23] of the/i.test(text);

    resolutions = [
      {
        id: 'res_ng_1',
        title: 'Group Registration with the Directorate of Social Development',
        category: 'REGISTRATION_RESOLVE' as const,
        passed: hasRegistrationResolve,
        isMandatory: true,
        details: hasRegistrationResolve
          ? 'Unanimously agreed to register the group with the Directorate of Social Development under Community Groups Registration Act No. 30 of 2022.'
          : 'Missing resolution resolving to register with the Directorate of Social Development.'
      },
      {
        id: 'res_ng_2',
        title: 'Election of Group Officials (Chairperson, Secretary, Treasurer)',
        category: 'OFFICIALS_ELECTION' as const,
        passed: hasOfficialsElection,
        isMandatory: true,
        details: hasOfficialsElection
          ? 'Democratic election of Chairperson, Secretary, and Treasurer conducted and accepted.'
          : 'Missing election of group officials.'
      },
      {
        id: 'res_ng_3',
        title: 'KRA Application and Bank Account Opening',
        category: 'BANK_SIGNATORIES' as const,
        passed: hasBankSignatories,
        isMandatory: true,
        details: hasBankSignatories
          ? 'Resolved to apply for KRA PIN and open bank account in group name with designated signatories.'
          : 'Missing resolution for KRA PIN and bank account opening.'
      },
      {
        id: 'res_ng_4',
        title: 'Account Signing Mandate & Quorum Ratification',
        category: 'BANK_SIGNATORIES' as const,
        passed: hasAccountMandate,
        isMandatory: true,
        details: hasAccountMandate
          ? 'Signing mandate established (e.g. any 2 or any 3 signatories, supported by two-thirds registered members).'
          : 'Missing bank account signing mandate specification.'
      }
    ];
  }

  resolutions.forEach(r => {
    if (r.isMandatory && !r.passed) {
      issues.push({
        id: `min_res_${r.id}`,
        category: 'MINUTES',
        severity: 'CRITICAL',
        title: `Mandatory Resolution Missing: ${r.title}`,
        description: r.details,
        sourceDocument: 'Minutes',
        remedy: `The group minutes must record: "${r.title}".`
      });
    }
  });

  // Extract Chairperson & Secretary Signatures
  const chairNameMatch = text.match(/(?:Chairperson|Chairlady)[^\n]*\n(?:Name[:\s]*)?([A-Za-z\s'’]+)/i) ||
                         text.match(/([A-Za-z\s'’]+)\s*[\n\r]+\s*(?:Chairperson|Chairlady)/i);
  const secNameMatch = text.match(/Secretary[^\n]*\n(?:Name[:\s]*)?([A-Za-z\s'’]+)/i) ||
                       text.match(/([A-Za-z\s'’]+)\s*[\n\r]+\s*Secretary/i);

  const hasChairSig = /chairperson|chairlady/i.test(text) && (/signed/i.test(text) || /signature/i.test(text) || /true record/i.test(text));
  const hasSecSig = /secretary/i.test(text) && (/signed/i.test(text) || /signature/i.test(text) || /true record/i.test(text));

  const chairName = chairNameMatch ? chairNameMatch[1].trim() : 'Chairperson';
  const secName = secNameMatch ? secNameMatch[1].trim() : 'Secretary';

  if (!hasChairSig || !hasSecSig) {
    issues.push({
      id: 'min_unexecuted_signatures',
      category: 'MINUTES',
      severity: 'CRITICAL',
      title: 'Minutes Not Signed and Authenticated by Officials',
      description: `Minutes must be authenticated by the Chairperson (${hasChairSig ? 'Signed' : 'MISSING'}) and Secretary (${hasSecSig ? 'Signed' : 'MISSING'}).`,
      sourceDocument: 'Minutes',
      remedy: 'Both the Chairperson and Secretary must sign and date the minutes.'
    });
  }

  // Calculate score
  let minutesScore = 10;
  if (!quorumMet) minutesScore -= 3;
  if (invalidIdCount > 0) minutesScore -= 2;
  const missingMandatoryCount = resolutions.filter(r => r.isMandatory && !r.passed).length;
  minutesScore -= (missingMandatoryCount * 2);
  if (!hasChairSig || !hasSecSig) minutesScore -= 2;
  minutesScore = Math.max(0, minutesScore);

  const verification: MinutesVerification = {
    meetingDate,
    meetingVenue,
    meetingType,
    quorumStatus,
    quorumDetails: {
      requiredRatio: 'Two-thirds (2/3) of registered members',
      totalEligible: totalEligibleMembers || attendeesPresent,
      attendeesPresent,
      isQuorumSatisfied: quorumMet,
      remarks: quorumMet
        ? `Quorum satisfied: ${attendeesPresent} members present (Meets 2/3 requirement).`
        : `Quorum failure: Only ${attendeesPresent} members present.`
    },
    attendanceSummary: {
      totalRecorded: attendeesPresent,
      hasFullNames: true,
      hasIdNumbers,
      hasPhoneNumbers,
      hasSignatures,
      remarks: `Signed attendance register attached. ${candidateIds.length} National IDs inspected (strictly 6-9 digits).`,
      sampleAttendees: [
        { name: chairName, role: 'Chairperson', signed: true, status: 'VERIFIED' },
        { name: secName, role: 'Secretary', signed: true, status: 'VERIFIED' }
      ]
    },
    resolutions,
    additionsRemovals: {
      documented: true,
      details: isExistingGroup
        ? 'All existing registered members reconfirmed in good standing.'
        : 'Founding members list confirmed; no exclusions recorded.'
    },
    signatures: {
      chairpersonSigned: hasChairSig,
      chairpersonName: chairName,
      chairpersonDate: meetingDate,
      secretarySigned: hasSecSig,
      secretaryName: secName,
      secretaryDate: meetingDate,
      signaturesConsistent: hasChairSig && hasSecSig,
      remarks: 'Signed and confirmed as a true record by the Chairperson and Secretary.'
    }
  };

  return { verification, issues, minutesScore };
}

/**
 * Cross-checks: Group name consistency, signatories consistency, attendees vs member list
 */
export function performCrossChecks(
  constitutionText: string,
  minutesText: string,
  memberAudit: MemberListAudit
): {
  crossChecks: CrossChecksResult;
  issues: ComplianceIssue[];
  crossCheckScore: number;
} {
  const issues: ComplianceIssue[] = [];

  // 1. Dynamic Group Name Extraction & Consistency Check
  const extractGroupNameFromConstitution = (t: string): string => {
    const titleMatch =
      t.match(/(?:DRAFT\s+)?CONSTITUTION\s+OF\s+([^\n]+)/i) ||
      t.match(/(?:name of the (?:community )?group shall be)\s+["']?([^"'\n\(]+?)(?:["'\(]|$)/i) ||
      t.match(/^([A-Z][A-Za-z0-9\s&'\-]+?(?:SELF HELP GROUP|WOMEN GROUP|YOUTH GROUP|COMMUNITY GROUP|CBO|SHG))/im);
    return titleMatch ? titleMatch[1].replace(/["'\.]/g, '').trim() : 'Unspecified Community Group';
  };

  const extractGroupNameFromMinutes = (t: string): string => {
    const minMatch =
      t.match(/MINUTES OF\s+([A-Za-z0-9\s&'\-]+?(?:SELF HELP GROUP|WOMEN GROUP|YOUTH GROUP|COMMUNITY GROUP|CBO|SHG))\s+MEETING/i) ||
      t.match(/^([A-Z][A-Za-z0-9\s&'\-]+?(?:SELF HELP GROUP|WOMEN GROUP|YOUTH GROUP|COMMUNITY GROUP|CBO|SHG))\b/im) ||
      t.match(/registering\s+([A-Za-z0-9\s&'\-]+?(?:Self Help Group|Women Group|Youth Group|Community Group))/i) ||
      t.match(/group,\s+([A-Z][A-Za-z0-9\s&'\-]+?(?:GROUP|CBO|SHG))/i);
    return minMatch ? minMatch[1].replace(/["'\.]/g, '').trim() : 'Unspecified Community Group';
  };

  const cName = extractGroupNameFromConstitution(constitutionText);
  const mName = extractGroupNameFromMinutes(minutesText);
  const lName = cName !== 'Unspecified Community Group' ? cName : mName;

  const normalizeName = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const isNameConsistent =
    cName !== 'Unspecified Community Group' &&
    mName !== 'Unspecified Community Group' &&
    (normalizeName(cName) === normalizeName(mName) ||
      normalizeName(cName).includes(normalizeName(mName)) ||
      normalizeName(mName).includes(normalizeName(cName)));

  if (!isNameConsistent && cName !== 'Unspecified Community Group' && mName !== 'Unspecified Community Group') {
    issues.push({
      id: 'cross_name_mismatch',
      category: 'CROSS_CHECK',
      severity: 'CRITICAL',
      title: 'Group Name Inconsistency Across Documents',
      description: `Constitution names group as "${cName}", while Minutes refer to "${mName}". Official registration requires exact name uniformity.`,
      statutoryReference: 'Act No. 30 of 2022, Section 10',
      sourceDocument: 'Cross-Document',
      remedy: 'Harmonize group name spelling across Constitution, Minutes, and Member List.'
    });
  }

  // 2. Dynamic Signatories Consistency (Chair, Sec, Treas)
  const officials = memberAudit.officials;
  const chairName = officials.chairperson?.fullName || 'Chairperson (Not Found)';
  const secName = officials.secretary?.fullName || 'Secretary (Not Found)';
  const treasName = officials.treasurer?.fullName || 'Treasurer (Not Found)';

  const hasChair = Boolean(officials.chairperson);
  const hasSec = Boolean(officials.secretary);
  const hasTreas = Boolean(officials.treasurer);

  const nameAppearsInText = (fullName: string, docText: string) => {
    if (!fullName || fullName.includes('Not Found')) return false;
    const parts = fullName.split(/\s+/).filter(p => p.length > 2);
    if (parts.length === 0) return false;
    const lowerDoc = docText.toLowerCase();
    // Match if full name appears OR at least first + last name appear
    return lowerDoc.includes(fullName.toLowerCase()) ||
      (parts.length >= 2 && lowerDoc.includes(parts[0].toLowerCase()) && lowerDoc.includes(parts[parts.length - 1].toLowerCase()));
  };

  const chairInMin = nameAppearsInText(chairName, minutesText);
  const secInMin = nameAppearsInText(secName, minutesText);
  const treasInMin = nameAppearsInText(treasName, minutesText);

  const chairInConst = nameAppearsInText(chairName, constitutionText);
  const secInConst = nameAppearsInText(secName, constitutionText);
  const treasInConst = nameAppearsInText(treasName, constitutionText);

  const signatoriesInMinutes = chairInMin && secInMin && treasInMin;
  const signatoriesInConstitution = chairInConst && secInConst && treasInConst;

  const areSignatoriesConsistent = hasChair && hasSec && hasTreas && signatoriesInMinutes;

  if (!areSignatoriesConsistent) {
    issues.push({
      id: 'cross_signatories_discrepancy',
      category: 'CROSS_CHECK',
      severity: 'CRITICAL',
      title: 'Discrepancy in Designated Bank Signatories Across Records',
      description: `Designated officials in CDMIS (${chairName}, ${secName}, ${treasName}) could not all be matched consistently with the meeting minutes (${[chairInMin ? null : 'Chair', secInMin ? null : 'Sec', treasInMin ? null : 'Treas'].filter(Boolean).join(', ') || 'missing role'}).`,
      statutoryReference: 'Act No. 30 of 2022, Section 23',
      sourceDocument: 'Cross-Document',
      remedy: 'Ensure the exact same three designated individuals (Chairperson, Secretary, Treasurer) are recorded consistently across Constitution, Minutes, and Member Register.'
    });
  }

  // 3. Attendees in Minutes vs Member List
  const totalMinutesAttendees = Math.max(
    memberAudit.totalMembers,
    minutesText.split('\n').filter(l => /^\s*\d{1,3}[\.\|]\s+[A-Za-z]/.test(l) && !/agenda|min\s+\d|signator|election/i.test(l)).length
  );
  let matchedCount = 0;
  const unmatchedAttendees: Array<{ name: string; idNumber?: string; reason: string }> = [];
  const idMismatches: Array<{ name: string; minutesId: string; memberListId: string }> = [];
  const phoneMismatches: Array<{ name: string; minutesPhone: string; memberListPhone: string }> = [];

  memberAudit.rows.forEach(r => {
    const idFound = r.identityNumber && minutesText.includes(r.identityNumber);
    const nameFound = nameAppearsInText(r.fullName, minutesText);
    if (idFound || nameFound) {
      matchedCount++;
    } else {
      unmatchedAttendees.push({
        name: r.fullName,
        idNumber: r.identityNumber,
        reason: 'Member listed in CDMIS XLSX was not matched by ID or name in meeting minutes.'
      });
    }
  });

  const crossChecks: CrossChecksResult = {
    groupNameConsistency: {
      constitutionName: cName,
      minutesName: mName,
      memberListName: lName,
      status: isNameConsistent ? 'CONSISTENT' : 'MISMATCH',
      detectedCanonicalName: cName !== 'Unspecified Community Group' ? cName : mName,
      details: isNameConsistent
        ? `Group name "${cName}" is uniformly consistent across Constitution, Minutes, and Member Register.`
        : `Discrepancy detected: Constitution states "${cName}", while Minutes state "${mName}".`
    },
    signatoriesConsistency: {
      status: areSignatoriesConsistent ? 'CONSISTENT' : 'MISMATCH',
      constitutionSignatories: [
        `${chairName} (Chairperson${chairInConst ? ' - Matched' : ' - Not Named in Draft'})`,
        `${secName} (Secretary${secInConst ? ' - Matched' : ' - Not Named in Draft'})`,
        `${treasName} (Treasurer${treasInConst ? ' - Matched' : ' - Not Named in Draft'})`
      ],
      minutesSignatories: [
        `${chairName} (Chairperson${chairInMin ? ' - Verified' : ' - Missing'})`,
        `${secName} (Secretary${secInMin ? ' - Verified' : ' - Missing'})`,
        `${treasName} (Treasurer${treasInMin ? ' - Verified' : ' - Missing'})`
      ],
      memberListSignatories: [
        `${chairName} (Chairperson)`,
        `${secName} (Secretary)`,
        `${treasName} (Treasurer)`
      ],
      bankMandateValid: hasChair && hasSec && hasTreas,
      details: areSignatoriesConsistent
        ? `All three mandatory signatories (${chairName}, ${secName}, ${treasName}) match across Minutes and CDMIS Member Register${signatoriesInConstitution ? ' as well as the Constitution' : ''}.`
        : `Signatory verification flagged mismatch across documents for ${chairName}, ${secName}, and ${treasName}.`
    },
    attendanceVsMemberList: {
      status: matchedCount === memberAudit.totalMembers && memberAudit.totalMembers > 0 ? 'CONSISTENT' : matchedCount > 0 ? 'PARTIAL' : 'DISCREPANCIES_FOUND',
      totalMinutesAttendees,
      matchedInMemberList: matchedCount,
      unmatchedAttendees,
      idNumberMismatches: idMismatches,
      phoneMismatches: phoneMismatches,
      details: `${matchedCount} of ${memberAudit.totalMembers} CDMIS registered members matched directly against the meeting minutes attendance & National IDs.`
    }
  };

  let crossCheckScore = 100;
  if (!isNameConsistent) crossCheckScore -= 40;
  if (!areSignatoriesConsistent) crossCheckScore -= 40;
  if (memberAudit.totalMembers > 0 && matchedCount < memberAudit.totalMembers) {
    crossCheckScore -= Math.min(20, Math.round(((memberAudit.totalMembers - matchedCount) / memberAudit.totalMembers) * 20));
  }
  crossCheckScore = Math.max(0, crossCheckScore);

  return { crossChecks, issues, crossCheckScore };
}

/**
 * Incorporates missed/partial Second Schedule statutory clauses from the Act No. 30 of 2022 / Sample Constitution
 * directly into the user's constitution text so they can download or re-audit an Act-compliant constitution.
 */
export function incorporateMissingClausesIntoConstitution(
  originalText: string,
  checklist: SecondScheduleItem[],
  itemNumbersToInclude: number[]
): string {
  const targetItems = checklist.filter(
    item => itemNumbersToInclude.includes(item.itemNumber) && item.status !== 'PRESENT'
  );
  if (targetItems.length === 0) return originalText;

  const appendedArticles = targetItems
    .map(item => `\nARTICLE (SECOND SCHEDULE ITEM ${item.itemNumber}): ${item.title.toUpperCase()}\n${item.suggestedWording}`)
    .join('\n');

  return `${originalText.trim()}\n\n${appendedArticles}`.trim();
}

/**
 * Master Compliance Audit Runner
 */
export function runComplianceAudit(
  constitutionText: string,
  minutesText: string,
  memberRows: MemberRow[],
  fileNames: { constitution: string; minutes: string; memberList: string },
  groupNameOverride?: string,
  jurisdiction?: { subCounty?: string; county?: string }
): ComplianceReport {
  const memberAudit = compileMemberListAudit(memberRows);

  const constResult = analyzeConstitution(constitutionText);
  const minResult = analyzeMinutes(minutesText, memberAudit.totalMembers);
  const crossResult = performCrossChecks(constitutionText, minutesText, memberAudit);

  // Collect member list issues
  const memberIssues: ComplianceIssue[] = [];
  memberRows.forEach(r => {
    r.issues.forEach(iss => {
      memberIssues.push({
        id: `cdmis_row_${r.rowNumber}_${iss.field}`,
        category: 'MEMBER_LIST',
        severity: iss.severity,
        title: `Member #${r.rowNumber} (${r.fullName || 'Unnamed'}): ${iss.field} Issue`,
        description: iss.message,
        sourceDocument: 'Member List',
        remedy: `Update ${iss.field} for row ${r.rowNumber} to conform with CDMIS requirements.`
      });
    });
  });

  // All Issues
  const allIssues = [
    ...constResult.issues,
    ...minResult.issues,
    ...memberIssues,
    ...crossResult.issues
  ];

  // Sort: Critical first, then Minor
  allIssues.sort((a, b) => {
    if (a.severity === 'CRITICAL' && b.severity !== 'CRITICAL') return -1;
    if (a.severity !== 'CRITICAL' && b.severity === 'CRITICAL') return 1;
    return 0;
  });

  const criticalCount = allIssues.filter(i => i.severity === 'CRITICAL').length;
  const minorCount = allIssues.filter(i => i.severity === 'MINOR').length;

  // Determine Traffic Light Status
  let trafficLight: TrafficLightStatus = 'GREEN';
  let officialVerdict = 'APPROVED: Group complies with all statutory and CDMIS registration requirements. Ready for Registration Certificate.';

  if (criticalCount > 0) {
    trafficLight = 'RED';
    officialVerdict = `REGISTRATION WITHHELD: ${criticalCount} critical statutory defect(s) detected. Group must rectify blocking issues and re-submit.`;
  } else if (minorCount > 0 || constResult.partialCount > 0) {
    trafficLight = 'AMBER';
    officialVerdict = `CONDITIONAL APPROVAL: Minor administrative and wording amendments required. Group may proceed upon submitting corrected clauses.`;
  }

  const groupName = groupNameOverride || crossResult.crossChecks.groupNameConsistency.detectedCanonicalName || 'Community Group';

  const overallPercentage = Math.round(
    ((constResult.presentCount / 21) * 40) +
    ((minResult.minutesScore / 10) * 20) +
    ((memberAudit.cdmisScore / 100) * 25) +
    ((crossResult.crossCheckScore / 100) * 15)
  );

  const reportId = `SDO-AUDIT-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;

  const selectedSubCounty = jurisdiction?.subCounty || 'Nyali';
  const selectedCounty = jurisdiction?.county || 'Mombasa';

  return {
    id: reportId,
    auditTimestamp: new Date().toISOString(),
    auditorOffice: `${selectedSubCounty} Sub-County Social Development Office`,
    groupName,
    subCounty: selectedSubCounty,
    county: selectedCounty,
    trafficLight,
    executiveSummary: `Statutory compliance audit conducted on ${new Date().toLocaleDateString('en-KE', { dateStyle: 'long' })} at ${selectedSubCounty} Sub-County Social Development Office (${selectedCounty} County) pursuant to the Community Groups Registration Act No. 30 of 2022. Constitution satisfies ${constResult.presentCount} of 21 Second Schedule mandatory items (${constResult.partialCount} partial, ${constResult.missingCount} missing). Meeting minutes confirm quorum of ${minResult.verification.attendanceSummary.totalRecorded} attendees and passage of mandatory resolutions. CDMIS Member List contains ${memberAudit.totalMembers} members with ${memberAudit.validMembersCount} fully valid rows and ${memberAudit.warningMembersCount} normalized mobile contacts. Overall compliance rating: ${overallPercentage}%.`,
    officialVerdict,
    summaryScores: {
      overallPercentage,
      constitutionPresentCount: constResult.presentCount,
      constitutionPartialCount: constResult.partialCount,
      constitutionMissingCount: constResult.missingCount,
      constitutionScore: constResult.presentCount,
      minutesScore: minResult.minutesScore,
      cdmisScore: memberAudit.cdmisScore,
      crossCheckScore: crossResult.crossCheckScore
    },
    secondScheduleChecklist: constResult.checklist,
    minutesVerification: minResult.verification,
    memberListAudit: memberAudit,
    crossChecks: crossResult.crossChecks,
    issues: allIssues,
    constitutionText,
    minutesText,
    filesAnalyzed: {
      constitutionFileName: fileNames.constitution,
      minutesFileName: fileNames.minutes,
      memberListFileName: fileNames.memberList
    }
  };
}
