// Sample Group Compliance Dossiers
// References official Sub-County Social Development formats:
// 1. New Groups: Mwarauka Self Help Group structure (Registration, Election, KRA & Bank Signatories)
// 2. Existing Groups: Njonjo Estate Women Group structure (Certificate Replacement / Renewal / Compliance under Act No. 30 of 2022)
// Rule: All names are strictly imaginary. All ID numbers are strictly 6, 7, 8, or 9 digits.

import { MemberRow } from '../types/compliance';

export interface SampleGroupDossier {
  id: string;
  groupName: string;
  subCounty: string;
  county: string;
  groupType: 'NEW_GROUP' | 'EXISTING_GROUP';
  groupCategory: string;
  description: string;
  expectedVerdict: 'AMBER' | 'RED' | 'GREEN';
  constitutionFileName: string;
  constitutionText: string;
  minutesFileName: string;
  minutesText: string;
  memberListFileName: string;
  memberRows: MemberRow[];
}

export const SAMPLE_CONSTITUTION_TEXT = `
CONSTITUTION OF AMANI COMMUNITY SELF HELP GROUP

ARTICLE 1: NAME OF THE GROUP
The name of the community group shall be Amani Community Self Help Group (hereinafter referred to as "the Group").

ARTICLE 2: REGISTERED OFFICE AND AREA OF OPERATION
The registered physical office of the Group shall be situated at Freretown Community Centre, Nyali Sub-County, Mombasa County.
P.O. Box 90120-80100 Mombasa. Email: amani.community.shg@gmail.com.
The operational jurisdiction shall be within Nyali Sub-County.

ARTICLE 3: OBJECTS AND PURPOSE
The objects for which the Group is formed are:
a) To mobilize collective savings and initiate table banking micro-credit schemes for members.
b) To promote mutual socio-economic welfare, healthcare emergency kitty, and family support.
c) To establish community sustainable livelihood ventures, agribusiness, and environmental clean-up initiatives.
The Group is strictly non-political, non-sectarian, and organized under the Community Groups Registration Act No. 30 of 2022.

ARTICLE 4: MEMBERSHIP QUALIFICATIONS AND PROCEDURE
a) Membership shall be open to Kenyan citizens resident in Nyali Sub-County aged 18 years and above of good character.
b) Admission shall be upon written application approved by the Management Committee and ratified by the General Meeting.
c) Termination or expulsion may occur upon voluntary resignation, death, or expulsion for gross violation of rules by a two-thirds majority resolution of members after being given 14 days written notice and a fair hearing.

ARTICLE 5: RIGHTS AND DUTIES OF MEMBERS
a) Rights: To attend general meetings, deliberate, vote, inspect group records upon notice, and access welfare benefits.
b) Duties: To attend scheduled meetings promptly, pay monthly contributions on or before the due date, and preserve group assets.

ARTICLE 6: ENTRANCE FEES, SUBSCRIPTIONS AND PENALTIES
a) Every applicant shall pay a non-refundable entrance fee of KES 1,000 upon admission.
b) Each member shall contribute a monthly savings subscription of KES 2,000 and a welfare kitty contribution of KES 500.
c) Late contribution shall attract a statutory default penalty of KES 200 per week.

ARTICLE 7: OFFICE-BEARERS AND MANAGEMENT COMMITTEE
The Management Committee shall consist of:
1. Chairperson - Amani Baraka Nzaro
2. Secretary - Baraka Rashid Mwamba
3. Treasurer - Zawadi Mohamed Omari
4. Vice-Chairperson - Neema Sudi Bakari
5. Vice-Secretary - Faraji Abdalla Mwema
6. Three elected Committee Members
Duties of each office-bearer shall be as delineated in this constitution.

ARTICLE 8: GENDER AND INCLUSION
In compliance with Article 27(8) of the Constitution of Kenya, not more than two-thirds of the members of the Management Committee shall be of the same gender. The Committee shall actively ensure representation of youth and persons with disabilities.

ARTICLE 9: TENURE AND TERM LIMITS
Office-bearers shall hold office for a renewable term of two (2) years, subject to a maximum of two (2) consecutive terms. Elections shall be conducted biennially at the Annual General Meeting by secret ballot.

ARTICLE 10: MEETINGS
a) Ordinary meetings shall be held on the third Saturday of every month.
b) The Annual General Meeting (AGM) shall be held once every year with 14 days written notice.
c) Special General Meetings (SGM) may be convened upon written requisition of at least one-third of registered members.

ARTICLE 11: QUORUM
The quorum for general meetings (AGM or SGM) shall be two-thirds (2/3) of the registered members. If quorum is not attained within one hour, the meeting shall stand adjourned for fourteen days.

ARTICLE 12: VOTING
Every registered member shall have one vote. Voting shall be by secret ballot or show of hands. In case of an equality of votes, the Chairperson shall exercise a casting vote. Proxy voting is disallowed.

ARTICLE 13: CUSTODY, INVESTMENT AND FUNDS MANAGEMENT
All cash received shall be banked within three (3) working days. Petty cash held by the Treasurer shall not exceed KES 10,000. No expenditure exceeding KES 20,000 shall be incurred without prior minute approval.

ARTICLE 14: BANK ACCOUNT AND SIGNATORIES
The Group shall open and maintain a bank account in its registered name with a regulated commercial bank.
The designated signatories shall be:
1. Chairperson (Amani Baraka Nzaro)
2. Secretary (Baraka Rashid Mwamba)
3. Treasurer (Zawadi Mohamed Omari)
Mandate: Any two of the three signatories, of which the Treasurer must be one for all withdrawals.

ARTICLE 15: AUDIT OF ACCOUNTS
All books of accounts shall be audited annually by an elected Internal Audit Supervisory Committee of three non-executive members or an independent auditor and tabled at the AGM.

ARTICLE 16: FINANCIAL YEAR
The financial year of the Group shall commence on 1st January and terminate on 31st December of each calendar year.

ARTICLE 17: CUSTODY OF MINUTES AND RECORDS
The Secretary shall maintain custody of minute books and the updated Register of Members. The Treasurer shall keep all books of accounts, receipts, and bank deposit slips.

ARTICLE 18: CONSTITUTIONAL AMENDMENTS
No alteration or amendment to this constitution shall be made except by a resolution passed by two-thirds (2/3) majority of members at an AGM/SGM and formally approved by the Sub-County Social Development Officer.

ARTICLE 19: DISPUTE RESOLUTION
Any internal dispute shall first be referred to an internal Elders Mediation Committee. If unresolved within 30 days, the dispute shall be submitted to the Sub-County Social Development Committee for conciliation before court proceedings.

ARTICLE 20: INSPECTION OF BOOKS
Any registered member or authorized government Social Development Officer may inspect books of accounts and the member register upon giving seven (7) days written notice to the Secretary.

ARTICLE 21: DISSOLUTION AND DISPOSAL OF ASSETS
The Group may be dissolved by a resolution supported by not less than three-fourths (3/4) of registered members at an SGM. Upon settlement of debts, remaining assets and funds shall not be distributed among members, but transferred to another registered community group with similar objectives subject to written approval of the Registrar / Social Development Officer.
`.trim();

// Format 1: New Group Registration (Mwarauka Self Help Group structure)
// Imaginary names, IDs strictly 6, 7, 8, or 9 digits
export const SAMPLE_NEW_GROUP_MINUTES_TEXT = `
MINUTES OF AMANI COMMUNITY SELF HELP GROUP MEETING

VENUE: Freretown Social Hall, Nyali Sub-County, Mombasa County
DATE: 17th October 2026
TIME: 1600 hrs

1. MEMBERS PRESENT
No. | Name | ID No. | Phone No. | Signature
1. Amani Baraka Nzaro | 32812234 | 0743715942 | [Signed]
2. Baraka Rashid Mwamba | 32173665 | 0708798255 | [Signed]
3. Zawadi Mohamed Omari | 31766001 | 0729325607 | [Signed]
4. Neema Sudi Bakari | 39514465 | 0742008239 | [Signed]
5. Faraji Abdalla Mwema | 39527411 | 0742575088 | [Signed]
6. Tamu Jumaa Kibet | 38269560 | 0753660987 | [Signed]
7. Mwanamisi Halima Juma | 34508496 | 0792681076 | [Signed]
8. Jabali Rashid Mwarauka | 38147988 | 0706822075 | [Signed]
9. Khadija Mwende Otieno | 29816365 | 0718882239 | [Signed]
10. Mishi Bakari Mwabungale | 29684109 | 0737993252 | [Signed]
11. Memaro Abdallah Salim | 37504368 | 0757471211 | [Signed]
12. Juma Mohamed Fondo | 36711689 | 0758296962 | [Signed]
13. Fatuma Iddi Chivatsi | 39474036 | 0111851217 | [Signed]
14. Jabbir Kassim Mramba | 37456933 | 0790222749 | [Signed]
15. Memaro Iddy Mwachofi | 89691323 | 0102575088 | [Signed]
16. Bahati Sudi Mwashighadi | 30249942 | 0732441413 | [Signed]

Absent with apology: None

2. MEETING AGENDA
1. Group registration with the Directorate of Social Development
2. Election of group officials
3. KRA application and account opening
4. Any other business

3. DELIBERATIONS & RESOLUTIONS
MIN 1/2026: Call to Order
The meeting was called to order at 1600 hrs. The members present were confirmed, a quorum was established, and the agenda was adopted.

MIN 2/2026: Group Registration with the Directorate of Social Development
The members discussed registering Amani Community Self Help Group with the Directorate of Social Development so that the group has legal recognition and can access government and partner support under the Community Groups Registration Act No. 30 of 2022.
Resolution: The members unanimously agreed to register the group as a Self Help Group with the Directorate of Social Development, Nyali Sub-County. The group officials were authorised to prepare and submit the application and supporting documents, including the minutes, constitution, and the list of members.

MIN 3/2026: Election of Group Officials
The members elected the following officials to serve the group:
Office | Name | ID No. | Phone No.
Chairperson | Amani Baraka Nzaro | 32812234 | 0743715942
Secretary | Baraka Rashid Mwamba | 32173665 | 0708798255
Treasurer | Zawadi Mohamed Omari | 31766001 | 0729325607
Resolution: The members accepted the officials elected above to serve the group.

MIN 4/2026: KRA Application and Account Opening
The members discussed applying to the Kenya Revenue Authority (KRA) for the group's PIN and opening a bank account in the name of Amani Community Self Help Group.
Resolution: The members resolved that the group should apply to KRA for a PIN and open a bank account in the name of Amani Community Self Help Group. The following members were authorised to carry out the KRA application and account opening, and to operate the account as signatories:
No. | Name | Role | ID No. | Phone No.
1 | Amani Baraka Nzaro | Chairperson | 32812234 | 0743715942
2 | Baraka Rashid Mwamba | Secretary | 32173665 | 0708798255
3 | Zawadi Mohamed Omari | Treasurer | 31766001 | 0729325607
4 | Neema Sudi Bakari | Member | 39514465 | 0742008239

Account Mandate: It was further resolved that any 3 of the above-listed signatories can transact on behalf of the group, supported by meeting minutes signed by at least 2/3 (two-thirds) of all registered members.

MIN 5/2026: Any Other Business
There was no other business raised.

MIN 6/2026: Adjournment
There being no other business, the Chairperson adjourned the meeting at 1800 hrs.

4. CONFIRMATION OF MINUTES
These minutes were read and confirmed as a true record of the meeting.

Chairperson:
Name: Amani Baraka Nzaro
ID No.: 32812234
Signature: [Signed: Amani Baraka Nzaro]
Date: 17th October 2026

Secretary:
Name: Baraka Rashid Mwamba
ID No.: 32173665
Signature: [Signed: Baraka Rashid Mwamba]
Date: 17th October 2026
`.trim();

// Format 2: Existing Group Compliance / Certificate Replacement / Renewal (Njonjo Estate Women Group structure)
// Imaginary names, IDs strictly 6, 7, 8, or 9 digits
export const SAMPLE_EXISTING_GROUP_MINUTES_TEXT = `
BARAKA PROGRESSIVE WOMEN GROUP
MINUTES OF THE MEETING HELD AT MKOMANI SOCIAL HALL, NYALI SUB-COUNTY, MOMBASA COUNTY

Date: 17 / 10 / 2026
Time: 1600hrs – 1800hrs
Venue: Mkomani

MEMBERS PRESENT
No. | Full Name | Position | ID No. | Tel No. | Present | Signature
1 | Teresia Amani Shiundu | Chairperson | 13594385 | 0723860394 | Present | [Signed]
2 | Musa Salim Kulumba | Secretary | 23262878 | 0725372298 | Present | [Signed]
3 | Francisca Mati Mugo | Treasurer | 23946135 | 0724983523 | Present | [Signed]
4 | Winnie Keter Chebet | Member | 27593709 | 0711761010 | Present | [Signed]
5 | Florence Sebi Alsiola | Member | 25809093 | 0707718707 | Present | [Signed]
6 | Edelah Mitare Alabala | Member | 25873098 | 0725324895 | Present | [Signed]
7 | Saupa Melyvine Wasike | Member | 24483037 | 0716477204 | Present | [Signed]
8 | Syprose Anyango Odhiambo | Member | 32739764 | 0790667073 | Present | [Signed]
9 | Milka Atandi Ludenyo | Member | 25856873 | 0715481144 | Present | [Signed]
10 | Susan M'Mboga Ludenyo | Member | 21610609 | 0722104500 | Present | [Signed]

In attendance: Ten (10) members, forming a quorum. Apologies: None.

AGENDA
1. Call to order and opening prayer
2. Introductions and confirmation of attendance
3. Replacement of the group's Certificate of Registration and statutory compliance update
4. Any other business
5. Closing prayer and adjournment

MIN 1/2026: CALL TO ORDER AND OPENING PRAYER
The meeting was called to order at 1600hrs by the Chairlady, Mrs. Teresia Amani Shiundu, who welcomed all members. A word of prayer was said.

MIN 2/2026: INTRODUCTIONS AND ATTENDANCE
Members introduced themselves and confirmed their attendance by signing the attendance register above. The Secretary confirmed that all ten (10) members were present and that a quorum had been formed.

MIN 3/2026: REPLACEMENT OF THE CERTIFICATE OF REGISTRATION & STATUTORY COMPLIANCE
The Chairlady informed members that the main agenda of the meeting was the replacement of the group's Certificate of Registration (Registration No. CSD/MSA/NYL/2019/0421), issued by the Directorate of Social Development, so that the group remains in good standing in line with the Community Groups Registration Act, No. 30 of 2022 and the regulations made under it. After deliberations, the members unanimously resolved as follows:
1. That the group, BARAKA PROGRESSIVE WOMEN GROUP, shall apply to the Directorate of Social Development, Nyali Sub-County, Mombasa County, for replacement of its Certificate of Registration.
2. That the officials, namely Teresia Amani Shiundu (Chairlady), Musa Salim Kulumba (Secretary) and Francisca Mati Mugo (Treasurer), be authorised to prepare, sign, submit and follow up all documents required for the replacement on behalf of the group.
3. That the group shall meet the prescribed replacement fee and any other statutory requirements, including a police abstract or other supporting documents where required.
4. That all ten (10) members listed above confirm that they are the current registered members of the group and that the group's details remain as per its registration records.
5. That, once the replacement certificate is issued, it shall be kept safely by the officials and a copy filed in the group's records.

MIN 4/2026: ANY OTHER BUSINESS
There being no other business, members agreed to meet again to receive feedback on the replacement and to plan the group's table banking and welfare activities.

MIN 5/2026: CLOSING AND ADJOURNMENT
The meeting was closed with a word of prayer by a member and was adjourned at 1800hrs.

Confirmed as a true record of the proceedings:

Teresia Amani Shiundu
Chairlady
Signature: [Signed: Teresia Amani Shiundu]
Date: 17th October 2026

Musa Salim Kulumba
Secretary
Signature: [Signed: Musa Salim Kulumba]
Date: 17th October 2026
`.trim();

// Imaginary Member Rows for New Group (Mwarauka format - 16 members)
// IDs strictly 6, 7, 8, or 9 digits
export const SAMPLE_NEW_GROUP_MEMBERS: MemberRow[] = [
  {
    rowNumber: 1,
    firstName: 'Amani',
    middleName: 'Baraka',
    lastName: 'Nzaro',
    fullName: 'Amani Baraka Nzaro',
    identityNumber: '32812234', // 8 digits
    memberRole: 'Chairperson',
    gender: 'Male',
    disability: 'No',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '254743715942',
    normalizedMobile: '254743715942',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 2,
    firstName: 'Baraka',
    middleName: 'Rashid',
    lastName: 'Mwamba',
    fullName: 'Baraka Rashid Mwamba',
    identityNumber: '32173665', // 8 digits
    memberRole: 'Secretary',
    gender: 'Male',
    disability: 'No',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '254708798255',
    normalizedMobile: '254708798255',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 3,
    firstName: 'Zawadi',
    middleName: 'Mohamed',
    lastName: 'Omari',
    fullName: 'Zawadi Mohamed Omari',
    identityNumber: '31766001', // 8 digits
    memberRole: 'Treasurer',
    gender: 'Female',
    disability: 'No',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '254729325607',
    normalizedMobile: '254729325607',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 4,
    firstName: 'Neema',
    middleName: 'Sudi',
    lastName: 'Bakari',
    fullName: 'Neema Sudi Bakari',
    identityNumber: '39514465', // 8 digits
    memberRole: 'Vice-Chairperson',
    gender: 'Female',
    disability: 'No',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '254742008239',
    normalizedMobile: '254742008239',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 5,
    firstName: 'Faraji',
    middleName: 'Abdalla',
    lastName: 'Mwema',
    fullName: 'Faraji Abdalla Mwema',
    identityNumber: '39527411', // 8 digits
    memberRole: 'Vice-Secretary',
    gender: 'Male',
    disability: 'No',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '254742575088',
    normalizedMobile: '254742575088',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 6,
    firstName: 'Tamu',
    middleName: 'Jumaa',
    lastName: 'Kibet',
    fullName: 'Tamu Jumaa Kibet',
    identityNumber: '38269560', // 8 digits
    memberRole: 'Member',
    gender: 'Male',
    disability: 'No',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '254753660987',
    normalizedMobile: '254753660987',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 7,
    firstName: 'Mwanamisi',
    middleName: 'Halima',
    lastName: 'Juma',
    fullName: 'Mwanamisi Halima Juma',
    identityNumber: '34508496', // 8 digits
    memberRole: 'Member',
    gender: 'Female',
    disability: 'No',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '254792681076',
    normalizedMobile: '254792681076',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 8,
    firstName: 'Jabali',
    middleName: 'Rashid',
    lastName: 'Mwarauka',
    fullName: 'Jabali Rashid Mwarauka',
    identityNumber: '38147988', // 8 digits
    memberRole: 'Member',
    gender: 'Male',
    disability: 'No',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '254706822075',
    normalizedMobile: '254706822075',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 9,
    firstName: 'Khadija',
    middleName: 'Mwende',
    lastName: 'Otieno',
    fullName: 'Khadija Mwende Otieno',
    identityNumber: '29816365', // 8 digits
    memberRole: 'Member',
    gender: 'Female',
    disability: 'No',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '254718882239',
    normalizedMobile: '254718882239',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 10,
    firstName: 'Mishi',
    middleName: 'Bakari',
    lastName: 'Mwabungale',
    fullName: 'Mishi Bakari Mwabungale',
    identityNumber: '29684109', // 8 digits
    memberRole: 'Member',
    gender: 'Female',
    disability: 'Physical',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '0737993252', // Local format
    normalizedMobile: '254737993252',
    isMobileValid: false,
    isIdValid: true,
    isRoleValid: true,
    issues: [
      {
        field: 'Mobile',
        message: 'Mobile entered in local format (0737993252). Normalized to CDMIS 254 format: 254737993252.',
        severity: 'MINOR'
      }
    ],
    status: 'WARNING'
  },
  {
    rowNumber: 11,
    firstName: 'Memaro',
    middleName: 'Abdallah',
    lastName: 'Salim',
    fullName: 'Memaro Abdallah Salim',
    identityNumber: '37504368', // 8 digits
    memberRole: 'Member',
    gender: 'Male',
    disability: 'No',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '254757471211',
    normalizedMobile: '254757471211',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 12,
    firstName: 'Juma',
    middleName: 'Mohamed',
    lastName: 'Fondo',
    fullName: 'Juma Mohamed Fondo',
    identityNumber: '36711689', // 8 digits
    memberRole: 'Member',
    gender: 'Male',
    disability: 'No',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '254758296962',
    normalizedMobile: '254758296962',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 13,
    firstName: 'Fatuma',
    middleName: 'Iddi',
    lastName: 'Chivatsi',
    fullName: 'Fatuma Iddi Chivatsi',
    identityNumber: '39474036', // 8 digits
    memberRole: 'Member',
    gender: 'Female',
    disability: 'No',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '254111851217',
    normalizedMobile: '254111851217',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 14,
    firstName: 'Jabbir',
    middleName: 'Kassim',
    lastName: 'Mramba',
    fullName: 'Jabbir Kassim Mramba',
    identityNumber: '37456933', // 8 digits
    memberRole: 'Member',
    gender: 'Male',
    disability: 'No',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '254790222749',
    normalizedMobile: '254790222749',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 15,
    firstName: 'Memaro',
    middleName: 'Iddy',
    lastName: 'Mwachofi',
    fullName: 'Memaro Iddy Mwachofi',
    identityNumber: '89691323', // 8 digits (valid 6-9 digits)
    memberRole: 'Member',
    gender: 'Male',
    disability: 'No',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '254102575088',
    normalizedMobile: '254102575088',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 16,
    firstName: 'Bahati',
    middleName: 'Sudi',
    lastName: 'Mwashighadi',
    fullName: 'Bahati Sudi Mwashighadi',
    identityNumber: '30249942', // 8 digits (valid 6-9 digits)
    memberRole: 'Member',
    gender: 'Female',
    disability: 'No',
    groupEmail: 'amani.community.shg@gmail.com',
    mobile: '254732441413',
    normalizedMobile: '254732441413',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  }
];

// Imaginary Member Rows for Existing Group (Njonjo Estate Women Group format - 10 members)
// IDs strictly 6, 7, 8, or 9 digits
export const SAMPLE_EXISTING_GROUP_MEMBERS: MemberRow[] = [
  {
    rowNumber: 1,
    firstName: 'Teresia',
    middleName: 'Amani',
    lastName: 'Shiundu',
    fullName: 'Teresia Amani Shiundu',
    identityNumber: '13594385', // 8 digits
    memberRole: 'Chairperson',
    gender: 'Female',
    disability: 'No',
    groupEmail: 'baraka.progressive@gmail.com',
    mobile: '254723860394',
    normalizedMobile: '254723860394',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 2,
    firstName: 'Musa',
    middleName: 'Salim',
    lastName: 'Kulumba',
    fullName: 'Musa Salim Kulumba',
    identityNumber: '23262878', // 8 digits
    memberRole: 'Secretary',
    gender: 'Male',
    disability: 'No',
    groupEmail: 'baraka.progressive@gmail.com',
    mobile: '254725372298',
    normalizedMobile: '254725372298',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 3,
    firstName: 'Francisca',
    middleName: 'Mati',
    lastName: 'Mugo',
    fullName: 'Francisca Mati Mugo',
    identityNumber: '23946135', // 8 digits
    memberRole: 'Treasurer',
    gender: 'Female',
    disability: 'No',
    groupEmail: 'baraka.progressive@gmail.com',
    mobile: '254724983523',
    normalizedMobile: '254724983523',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 4,
    firstName: 'Winnie',
    middleName: 'Keter',
    lastName: 'Chebet',
    fullName: 'Winnie Keter Chebet',
    identityNumber: '27593709', // 8 digits
    memberRole: 'Member',
    gender: 'Female',
    disability: 'No',
    groupEmail: 'baraka.progressive@gmail.com',
    mobile: '254711761010',
    normalizedMobile: '254711761010',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 5,
    firstName: 'Florence',
    middleName: 'Sebi',
    lastName: 'Alsiola',
    fullName: 'Florence Sebi Alsiola',
    identityNumber: '25809093', // 8 digits
    memberRole: 'Member',
    gender: 'Female',
    disability: 'No',
    groupEmail: 'baraka.progressive@gmail.com',
    mobile: '254707718707',
    normalizedMobile: '254707718707',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 6,
    firstName: 'Edelah',
    middleName: 'Mitare',
    lastName: 'Alabala',
    fullName: 'Edelah Mitare Alabala',
    identityNumber: '25873098', // 8 digits
    memberRole: 'Member',
    gender: 'Female',
    disability: 'No',
    groupEmail: 'baraka.progressive@gmail.com',
    mobile: '254725324895',
    normalizedMobile: '254725324895',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 7,
    firstName: 'Saupa',
    middleName: 'Melyvine',
    lastName: 'Wasike',
    fullName: 'Saupa Melyvine Wasike',
    identityNumber: '24483037', // 8 digits
    memberRole: 'Member',
    gender: 'Female',
    disability: 'No',
    groupEmail: 'baraka.progressive@gmail.com',
    mobile: '254716477204',
    normalizedMobile: '254716477204',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 8,
    firstName: 'Syprose',
    middleName: 'Anyango',
    lastName: 'Odhiambo',
    fullName: 'Syprose Anyango Odhiambo',
    identityNumber: '32739764', // 8 digits
    memberRole: 'Member',
    gender: 'Female',
    disability: 'No',
    groupEmail: 'baraka.progressive@gmail.com',
    mobile: '254790667073',
    normalizedMobile: '254790667073',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 9,
    firstName: 'Milka',
    middleName: 'Atandi',
    lastName: 'Ludenyo',
    fullName: 'Milka Atandi Ludenyo',
    identityNumber: '25856873', // 8 digits
    memberRole: 'Member',
    gender: 'Female',
    disability: 'Physical',
    groupEmail: 'baraka.progressive@gmail.com',
    mobile: '254715481144',
    normalizedMobile: '254715481144',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  },
  {
    rowNumber: 10,
    firstName: 'Susan',
    middleName: "M'Mboga",
    lastName: 'Ludenyo',
    fullName: "Susan M'Mboga Ludenyo",
    identityNumber: '21610609', // 8 digits
    memberRole: 'Member',
    gender: 'Female',
    disability: 'No',
    groupEmail: 'baraka.progressive@gmail.com',
    mobile: '254722104500',
    normalizedMobile: '254722104500',
    isMobileValid: true,
    isIdValid: true,
    isRoleValid: true,
    issues: [],
    status: 'VALID'
  }
];

// Dossier for New Group (Mwarauka format)
export const SAMPLE_NEW_GROUP_DOSSIER: SampleGroupDossier = {
  id: 'sample-new-group-shg',
  groupName: 'Amani Community Self Help Group',
  subCounty: 'Nyali',
  county: 'Mombasa',
  groupType: 'NEW_GROUP',
  groupCategory: 'Self Help Group',
  description: 'New Group Formation structure (Mwarauka reference): 16 imaginary members, registration resolve, election of officials, KRA PIN & account opening, 6-9 digit IDs.',
  expectedVerdict: 'GREEN',
  constitutionFileName: 'Sample_Constitution.pdf',
  constitutionText: SAMPLE_CONSTITUTION_TEXT,
  minutesFileName: 'Sample_Minutes.pdf',
  minutesText: SAMPLE_NEW_GROUP_MINUTES_TEXT,
  memberListFileName: 'Sample_Member_List.xlsx',
  memberRows: SAMPLE_NEW_GROUP_MEMBERS
};

// Dossier for Existing Group (Njonjo Estate Women Group format)
export const SAMPLE_EXISTING_GROUP_DOSSIER: SampleGroupDossier = {
  id: 'sample-existing-group-shg',
  groupName: 'Baraka Progressive Women Group',
  subCounty: 'Nyali',
  county: 'Mombasa',
  groupType: 'EXISTING_GROUP',
  groupCategory: 'Women Group',
  description: 'Existing Group Compliance structure (Njonjo Estate reference): 10 imaginary members, certificate replacement & statutory compliance update under Act No. 30 of 2022, 6-9 digit IDs.',
  expectedVerdict: 'GREEN',
  constitutionFileName: 'Sample_Constitution.pdf',
  constitutionText: SAMPLE_CONSTITUTION_TEXT
    .replace(/AMANI COMMUNITY SELF HELP GROUP/g, 'BARAKA PROGRESSIVE WOMEN GROUP')
    .replace(/Amani Community Self Help Group/gi, 'Baraka Progressive Women Group')
    .replace(/Amani Baraka Nzaro/g, 'Teresia Amani Shiundu')
    .replace(/Baraka Rashid Mwamba/g, 'Musa Salim Kulumba')
    .replace(/Zawadi Mohamed Omari/g, 'Francisca Mati Mugo'),
  minutesFileName: 'Sample_Minutes.pdf',
  minutesText: SAMPLE_EXISTING_GROUP_MINUTES_TEXT,
  memberListFileName: 'Sample_Member_List.xlsx',
  memberRows: SAMPLE_EXISTING_GROUP_MEMBERS
};

export const SAMPLE_INCOMPLETE_CONSTITUTION_TEXT = `
DRAFT CONSTITUTION OF AMANI COMMUNITY SELF HELP GROUP

ARTICLE 1: NAME OF THE GROUP
The name of the community group shall be Amani Community Self Help Group (hereinafter referred to as "the Group").

ARTICLE 2: REGISTERED OFFICE AND AREA OF OPERATION
The registered physical office of the Group shall be situated at Freretown Community Centre, Nyali Sub-County, Mombasa County.
P.O. Box 90120-80100 Mombasa. Email: amani.community.shg@gmail.com.

ARTICLE 3: OBJECTS AND PURPOSE
The objects for which the Group is formed are:
a) To mobilize collective savings and initiate table banking micro-credit schemes for members.
b) To promote mutual socio-economic welfare and family support.

ARTICLE 4: MEMBERSHIP QUALIFICATIONS
Membership shall be open to Kenyan citizens resident in Nyali Sub-County aged 18 years and above.

ARTICLE 5: OFFICE-BEARERS
The Management Committee shall consist of:
1. Chairperson - Amani Baraka Nzaro
2. Secretary - Baraka Rashid Mwamba
3. Treasurer - Zawadi Mohamed Omari

ARTICLE 6: MEETINGS AND QUORUM
Ordinary meetings shall be held monthly. Quorum for meetings shall be two-thirds (2/3) of registered members.

ARTICLE 7: BANK ACCOUNT AND SIGNATORIES
The Group shall maintain a bank account with three designated signatories: Chairperson (Amani Baraka Nzaro), Secretary (Baraka Rashid Mwamba), and Treasurer (Zawadi Mohamed Omari).
`.trim();

export const CDMIS_COLUMN_HEADERS = [
  'FirstName',
  'MiddleName',
  'LastName',
  'IdentityNumber',
  'MemberRole',
  'Gender',
  'Disability',
  'Group Email',
  'Mobile'
];


