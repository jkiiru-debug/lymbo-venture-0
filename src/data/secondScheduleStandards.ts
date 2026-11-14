// Statutory Second Schedule Checklist Items
// Community Groups Registration Act No. 30 of 2022 (Laws of Kenya)
// Matters to be Provided for in the Constitution of a Community Group

export interface StandardScheduleItemDefinition {
  itemNumber: number;
  title: string;
  statutoryRequirement: string;
  legalBasis: string;
  defaultSeverity: 'CRITICAL' | 'MINOR';
  sampleClauseTemplate: string;
}

export const SECOND_SCHEDULE_STANDARDS: StandardScheduleItemDefinition[] = [
  {
    itemNumber: 1,
    title: 'Name of the Community Group',
    statutoryRequirement: 'The official name of the community group, ensuring consistency across all registration records and conforming with Act No. 30 of 2022.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 1 & Section 10',
    defaultSeverity: 'CRITICAL',
    sampleClauseTemplate: 'The name of the community group shall be "[Group Name] Self Help Group" (hereinafter referred to as "the Group").'
  },
  {
    itemNumber: 2,
    title: 'Registered Office & Physical Location',
    statutoryRequirement: 'The postal address, physical location, email, sub-county, ward, and defined area of operation of the community group.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 2',
    defaultSeverity: 'CRITICAL',
    sampleClauseTemplate: 'The registered physical office of the Group shall be situated at [Location/Village/Town], [Ward], [Sub-County], [County], P.O. Box [Number], Email: [group@domain.com]. The operational jurisdiction shall be within [Sub-County] Sub-County.'
  },
  {
    itemNumber: 3,
    title: 'Objects and Purpose of the Group',
    statutoryRequirement: 'Clear, lawful, and specific socio-economic, welfare, or developmental objects for which the group is established, without political or unlawful pursuits.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 3 & Section 4',
    defaultSeverity: 'CRITICAL',
    sampleClauseTemplate: 'The objects of the Group shall be: (a) To promote economic empowerment through collective savings and revolving micro-credit; (b) To foster mutual social welfare and emergency assistance for members; (c) To initiate community-driven sustainable livelihood projects.'
  },
  {
    itemNumber: 4,
    title: 'Membership Qualification, Admission & Expulsion',
    statutoryRequirement: 'Qualifications for membership, categories of members, admission procedures, grounds for suspension or termination, and fair hearing safeguards.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 4',
    defaultSeverity: 'CRITICAL',
    sampleClauseTemplate: 'Membership is open to any Kenyan citizen resident within the area of operation aged 18 years and above. Admission shall be upon written application approved by the Management Committee. Termination may occur upon voluntary resignation, death, or expulsion for gross misconduct by two-thirds resolution of members after a fair hearing.'
  },
  {
    itemNumber: 5,
    title: 'Rights, Duties and Obligations of Members',
    statutoryRequirement: 'Express rights to participate, attend meetings, inspect records, and vote; corresponding duties to pay dues and abide by lawful resolutions.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 5',
    defaultSeverity: 'MINOR',
    sampleClauseTemplate: 'Every member shall have the right to attend general meetings, vote, inspect group records upon notice, and benefit from group welfare. Every member has the duty to attend scheduled meetings punctually, pay monthly contributions, and respect the constitution.'
  },
  {
    itemNumber: 6,
    title: 'Entrance Fees, Subscriptions & Late Penalties',
    statutoryRequirement: 'Designated non-refundable entrance fee, monthly/periodic subscriptions, investment shares, and explicit rules on default and fines.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 6',
    defaultSeverity: 'MINOR',
    sampleClauseTemplate: 'New members shall pay a non-refundable registration fee of KES [Amount]. Regular monthly contributions shall be KES [Amount] payable by the 5th of each month. Default in timely payment shall attract a late fine of KES [Amount] per week.'
  },
  {
    itemNumber: 7,
    title: 'Office-Bearers & Management Committee Structure',
    statutoryRequirement: 'Defined offices (Chairperson, Vice-Chairperson, Secretary, Vice-Secretary, Treasurer, Committee Members), qualifications, and clear division of powers.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 7',
    defaultSeverity: 'CRITICAL',
    sampleClauseTemplate: 'The management of the Group shall be vested in an Executive Committee comprising: (1) Chairperson; (2) Vice-Chairperson; (3) Secretary; (4) Vice-Secretary; (5) Treasurer; and (6) three Committee Members. Duties of each official shall be strictly as delineated in this constitution.'
  },
  {
    itemNumber: 8,
    title: 'Gender and Special Interest Groups Representation',
    statutoryRequirement: 'Affirmative compliance with Article 27(8) of the Constitution of Kenya (two-thirds gender rule) and inclusion of Youth and Persons with Disabilities (PWDs).',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 8 & Constitution of Kenya Art. 27(8)',
    defaultSeverity: 'CRITICAL',
    sampleClauseTemplate: 'In the election and appointment of office-bearers, not more than two-thirds of the members of the Management Committee shall be of the same gender. The Committee shall actively include at least one representative of youth and one person living with disability where represented in membership.'
  },
  {
    itemNumber: 9,
    title: 'Tenure and Term Limits of Office-Bearers',
    statutoryRequirement: 'Fixed term length (e.g. 1 to 3 years), maximum consecutive terms (term limits to prevent perpetual hold of office), and election cycle.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 9',
    defaultSeverity: 'CRITICAL',
    sampleClauseTemplate: 'Office-bearers shall hold office for a renewable term of two (2) years, subject to a maximum of two (2) consecutive terms. Elections shall be conducted biennially at the Annual General Meeting by secret ballot or show of hands.'
  },
  {
    itemNumber: 10,
    title: 'Ordinary, Annual (AGM) and Special (SGM) Meetings',
    statutoryRequirement: 'Frequencies, convening mechanisms, notice periods (e.g. 14 or 21 days for AGM; 7 days for SGM), and agenda requirements.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 10',
    defaultSeverity: 'MINOR',
    sampleClauseTemplate: 'The Group shall hold monthly ordinary meetings. The Annual General Meeting (AGM) shall be held once every calendar year within four months of the financial year end with 14 days written notice. A Special General Meeting (SGM) may be convened upon written request of one-third of the members.'
  },
  {
    itemNumber: 11,
    title: 'Quorum Requirements for Meetings',
    statutoryRequirement: 'Explicit mathematical or fractional quorum for General Meetings and Management Committee meetings (e.g. two-thirds or simple majority of active members).',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 11',
    defaultSeverity: 'CRITICAL',
    sampleClauseTemplate: 'The quorum for any General Meeting (AGM or SGM) shall be two-thirds (2/3) of the fully paid-up registered members. The quorum for Management Committee meetings shall be five (5) members including at least two principal signatories. If quorum is not attained within one hour, the meeting stands adjourned.'
  },
  {
    itemNumber: 12,
    title: 'Voting Procedures and Member Entitlements',
    statutoryRequirement: 'One-member-one-vote principle, voting methods (secret ballot or acclamation), casting vote of presiding officer, and proxy voting rules.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 12',
    defaultSeverity: 'MINOR',
    sampleClauseTemplate: 'Every fully registered member shall have one vote. Voting shall be by secret ballot or show of hands as determined by the meeting. In the event of an equality of votes, the Chairperson shall have a casting vote in addition to their deliberate vote. Proxy voting is strictly disallowed.'
  },
  {
    itemNumber: 13,
    title: 'Custody, Investment and Management of Funds & Assets',
    statutoryRequirement: 'Rules on capital preservation, permitted expenditures, safe custody of cash/assets, and asset register maintenance.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 13',
    defaultSeverity: 'CRITICAL',
    sampleClauseTemplate: 'All group funds shall be banked within three (3) working days of receipt. Petty cash shall not exceed KES 10,000 held by the Treasurer. No expenditure exceeding KES 20,000 shall be incurred without prior written approval of the Management Committee and minute record.'
  },
  {
    itemNumber: 14,
    title: 'Bank Account Operations & Designated Signatories',
    statutoryRequirement: 'Mandatory bank account opening in group name, minimum of three (3) designated signatories (Chairperson, Secretary, Treasurer), and signing mandate.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 14 & Section 23',
    defaultSeverity: 'CRITICAL',
    sampleClauseTemplate: 'The Group shall open and maintain a bank account in its registered name with a regulated commercial bank. The signatories shall be three: Chairperson, Secretary, and Treasurer. The signing mandate shall be any two (2) of the three principal signatories, with the Treasurer being mandatory on all withdrawals.'
  },
  {
    itemNumber: 15,
    title: 'Audit of Accounts and Inspection by Members',
    statutoryRequirement: 'Annual audit by qualified independent auditor or elected internal supervisory committee, and presentation of audited accounts at the AGM.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 15',
    defaultSeverity: 'CRITICAL',
    sampleClauseTemplate: 'An independent auditor or an Internal Audit Supervisory Committee of three (3) non-executive members elected at the AGM shall audit all books and financial records annually. Audited financial statements shall be presented to all members at the AGM.'
  },
  {
    itemNumber: 16,
    title: 'Financial Year of the Community Group',
    statutoryRequirement: 'Specific twelve-month accounting period (e.g. 1st January to 31st December, or 1st July to 30th June).',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 16',
    defaultSeverity: 'MINOR',
    sampleClauseTemplate: 'The financial year of the Group shall commence on the first (1st) day of January and terminate on the thirty-first (31st) day of December of the same year.'
  },
  {
    itemNumber: 17,
    title: 'Record Keeping, Minute Books & Register of Members',
    statutoryRequirement: 'Maintenance and safe custody of register of members, minute books, financial ledgers, and inventory of assets.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 17',
    defaultSeverity: 'MINOR',
    sampleClauseTemplate: 'The Secretary shall maintain an accurate minute book and an updated Register of Members in compliance with the Social Development CDMIS template. The Treasurer shall keep proper books of accounts and receipt vouchers.'
  },
  {
    itemNumber: 18,
    title: 'Amendment and Alteration of the Constitution',
    statutoryRequirement: 'Special resolution threshold (two-thirds majority at AGM/SGM) and mandatory written approval from the Sub-County Social Development Officer / Registrar.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 18 & Section 13',
    defaultSeverity: 'CRITICAL',
    sampleClauseTemplate: 'No alteration, amendment, or addition to this constitution shall be made except by a resolution passed by two-thirds (2/3) majority of members present at an AGM or SGM, and no amendment shall take effect until formally approved and registered by the Sub-County Social Development Officer.'
  },
  {
    itemNumber: 19,
    title: 'Dispute Resolution and Conflict Management',
    statutoryRequirement: 'Internal dispute mechanism: mediation, elders committee, and referral to Sub-County Social Development Committee prior to court action.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 19 & Section 27',
    defaultSeverity: 'CRITICAL',
    sampleClauseTemplate: 'Any dispute arising between members or officials shall in the first instance be referred to an internal Elders Ad-hoc Mediation Committee. If unresolved within 30 days, the matter shall be submitted to the Sub-County Social Development Officer for conciliation before initiating legal court proceedings.'
  },
  {
    itemNumber: 20,
    title: 'Inspection of Books by Members & Authorized Officers',
    statutoryRequirement: 'Rights of any active member or government social development officer to inspect books, accounts, and member register upon reasonable notice.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 20 & Section 25',
    defaultSeverity: 'MINOR',
    sampleClauseTemplate: 'All books of accounts, minutes, and register of members shall be open to inspection by any member of the Group or authorized Social Development Officer at the registered office upon giving seven (7) days written notice to the Secretary.'
  },
  {
    itemNumber: 21,
    title: 'Dissolution, Winding-Up & Disposal of Net Assets',
    statutoryRequirement: 'Dissolution resolution (three-quarters majority), clearance of debts, prohibition of distributing group assets among members for personal gain, and transfer to a similar registered group.',
    legalBasis: 'Act No. 30 of 2022, Second Schedule, Item 21 & Section 30',
    defaultSeverity: 'CRITICAL',
    sampleClauseTemplate: 'The Group may be dissolved by a resolution supported by not less than three-fourths (3/4) of registered members at an SGM convened for that purpose. Upon dissolution and after settling all lawful debts, remaining assets and funds shall not be distributed among members, but transferred to another registered community group with similar objectives subject to written approval of the Registrar / Social Development Officer.'
  }
];
