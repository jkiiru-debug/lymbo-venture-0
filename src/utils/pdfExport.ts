// Official Kenya Government Compliance Audit Report PDF Generator
// Uses jsPDF and jspdf-autotable

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ComplianceReport } from '../types/compliance';

export function exportComplianceReportPDF(report: ComplianceReport) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const primaryGreen = [15, 81, 50]; // #0F5132
  const goldAccent = [197, 155, 39]; // #C59B27
  const darkStone = [40, 40, 40];

  // Helper for center text
  const centerText = (text: string, y: number, fontSize = 10, isBold = false) => {
    doc.setFontSize(fontSize);
    doc.setFont('helvetica', isBold ? 'bold' : 'normal');
    doc.text(text, pageWidth / 2, y, { align: 'center' });
  };

  // Official Certificate Header Bar
  doc.setFillColor(primaryGreen[0], primaryGreen[1], primaryGreen[2]);
  doc.rect(0, 0, pageWidth, 8, 'F');
  doc.setFillColor(goldAccent[0], goldAccent[1], goldAccent[2]);
  doc.rect(0, 8, pageWidth, 2, 'F');

  // Official Certificate Crest & Masthead
  let y = 18;
  doc.setDrawColor(goldAccent[0], goldAccent[1], goldAccent[2]);
  doc.setLineWidth(0.5);
  doc.rect(14, 12, pageWidth - 28, 28, 'S');

  doc.setTextColor(primaryGreen[0], primaryGreen[1], primaryGreen[2]);
  centerText('COMMUNITY GROUPS DOCUMENT VERIFICATION', y, 13, true);
  y += 5.5;
  doc.setTextColor(darkStone[0], darkStone[1], darkStone[2]);
  centerText(`${report.subCounty.toUpperCase()} SUB-COUNTY SOCIAL DEVELOPMENT OFFICE`, y, 10.5, true);
  y += 4.5;
  centerText(`${report.county.toUpperCase()} COUNTY JURISDICTION • STATUTORY REGISTRATION AUDIT`, y, 8.5, false);
  y += 4.5;
  doc.setTextColor(120, 90, 10);
  centerText('Pursuant to the Community Groups Registration Act No. 30 of 2022', y, 8, true);
  doc.setTextColor(darkStone[0], darkStone[1], darkStone[2]);
  y += 8;

  // Title Ribbon
  doc.setFillColor(245, 245, 240);
  doc.rect(14, y, pageWidth - 28, 9, 'F');
  doc.setDrawColor(primaryGreen[0], primaryGreen[1], primaryGreen[2]);
  doc.setLineWidth(0.4);
  doc.rect(14, y, pageWidth - 28, 9, 'S');

  doc.setTextColor(primaryGreen[0], primaryGreen[1], primaryGreen[2]);
  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'bold');
  doc.text('OFFICIAL STATUTORY COMPLIANCE CERTIFICATE & AUDIT REPORT', pageWidth / 2, y + 6, { align: 'center' });
  doc.setTextColor(darkStone[0], darkStone[1], darkStone[2]);
  y += 14;

  // Group Metadata Card
  doc.setFillColor(252, 252, 250);
  doc.setDrawColor(220, 220, 215);
  doc.rect(14, y, pageWidth - 28, 28, 'FD');

  doc.setFontSize(8.2);
  doc.setFont('helvetica', 'bold');
  doc.text('Group Name:', 18, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.text(doc.splitTextToSize(report.groupName, 76), 42, y + 6);

  doc.setFont('helvetica', 'bold');
  doc.text('Audit Ref No:', 123, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.text(report.id, 148, y + 6);

  doc.setFont('helvetica', 'bold');
  doc.text('Sub-County:', 18, y + 14);
  doc.setFont('helvetica', 'normal');
  doc.text(`${report.subCounty} Sub-County, ${report.county} County`, 42, y + 14);

  doc.setFont('helvetica', 'bold');
  doc.text('Audit Date:', 123, y + 14);
  doc.setFont('helvetica', 'normal');
  doc.text(new Date(report.auditTimestamp).toLocaleDateString('en-KE', { dateStyle: 'medium' }), 148, y + 14);

  doc.setFont('helvetica', 'bold');
  doc.text('Governing Law:', 18, y + 22);
  doc.setFont('helvetica', 'normal');
  doc.text('Community Groups Registration Act No. 30 of 2022', 42, y + 22);

  doc.setFont('helvetica', 'bold');
  doc.text('Rating:', 123, y + 22);
  doc.setFont('helvetica', 'bold');
  doc.text(`${report.summaryScores.overallPercentage}% (${report.summaryScores.constitutionPresentCount}/21 Items)`, 148, y + 22);

  y += 33;

  // Traffic Light Verdict Banner
  const verdictColors = {
    GREEN: { bg: [230, 247, 238], border: [20, 108, 67], text: [15, 81, 50], label: 'STATUTORY COMPLIANT - APPROVED FOR REGISTRATION' },
    AMBER: { bg: [255, 248, 225], border: [217, 130, 0], text: [160, 90, 0], label: 'CONDITIONAL COMPLIANCE - PENDING MINOR AMENDMENTS' },
    RED: { bg: [254, 237, 237], border: [214, 48, 49], text: [180, 20, 20], label: 'NON-COMPLIANT - CRITICAL STATUTORY DEFECTS FOUND' }
  };

  const vInfo = verdictColors[report.trafficLight];
  doc.setFillColor(vInfo.bg[0], vInfo.bg[1], vInfo.bg[2]);
  doc.setDrawColor(vInfo.border[0], vInfo.border[1], vInfo.border[2]);
  doc.setLineWidth(0.6);
  doc.roundedRect(14, y, pageWidth - 28, 12, 1.5, 1.5, 'FD');

  doc.setTextColor(vInfo.text[0], vInfo.text[1], vInfo.text[2]);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(`VERDICT: ${vInfo.label}`, pageWidth / 2, y + 7.5, { align: 'center' });
  doc.setTextColor(darkStone[0], darkStone[1], darkStone[2]);
  y += 17;

  // Executive Scores Matrix
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text('1. STATUTORY COMPLIANCE SUMMARY SCORES', 14, y);
  y += 4;

  const scoreData = [
    [
      `Second Schedule (Act 30/2022)\n${report.summaryScores.constitutionPresentCount}/21 Present, ${report.summaryScores.constitutionPartialCount} Partial, ${report.summaryScores.constitutionMissingCount} Missing`,
      `Minutes Verification\nQuorum: ${report.minutesVerification.quorumStatus} | ${report.minutesVerification.attendanceSummary.totalRecorded} Attendees`,
      `CDMIS Member Quality\n${report.summaryScores.cdmisScore}% Valid | 254 Format Enforced`,
      `Cross-Checks\nNames, IDs & Signatories: ${report.crossChecks.groupNameConsistency.status}`
    ]
  ];

  autoTable(doc, {
    startY: y,
    head: [['Constitution Audit', 'Minutes Verification', 'CDMIS Register', 'Cross-Checks']],
    body: scoreData,
    theme: 'grid',
    headStyles: {
      fillColor: [15, 81, 50],
      textColor: [255, 255, 255],
      fontSize: 8.5,
      fontStyle: 'bold',
      halign: 'center'
    },
    bodyStyles: {
      fontSize: 8,
      cellPadding: 3,
      halign: 'center'
    },
    margin: { left: 14, right: 14 }
  });

  y = (doc as any).lastAutoTable.finalY + 8;

  // Executive Summary Narrative
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('Auditor Executive Remarks:', 14, y);
  y += 4;
  doc.setFont('helvetica', 'normal');
  const summaryLines = doc.splitTextToSize(report.executiveSummary, pageWidth - 28);
  doc.text(summaryLines, 14, y);
  y += (summaryLines.length * 4) + 6;

  // Section 2: Critical & Minor Issues Table
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`2. STATUTORY ISSUES REGISTER (${report.issues.length} Issues Identified)`, 14, y);
  y += 4;

  const issueRows = report.issues.map(iss => [
    iss.severity,
    iss.sourceDocument,
    iss.title,
    iss.description,
    iss.remedy
  ]);

  if (issueRows.length === 0) {
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'italic');
    doc.text('No statutory or CDMIS compliance defects detected. Group documentation is fully compliant.', 14, y + 4);
    y += 10;
  } else {
    autoTable(doc, {
      startY: y,
      head: [['Severity', 'Document', 'Statutory Issue', 'Finding / Detail', 'Prescribed Remedy']],
      body: issueRows,
      theme: 'grid',
      headStyles: {
        fillColor: [197, 155, 39],
        textColor: [20, 20, 20],
        fontSize: 8,
        fontStyle: 'bold'
      },
      columnStyles: {
        0: { cellWidth: 20, fontStyle: 'bold' },
        1: { cellWidth: 24 },
        2: { cellWidth: 38, fontStyle: 'bold' },
        3: { cellWidth: 54 },
        4: { cellWidth: 46 }
      },
      bodyStyles: {
        fontSize: 7.5,
        cellPadding: 2.5
      },
      didParseCell: (data) => {
        if (data.column.index === 0 && data.section === 'body') {
          if (data.cell.raw === 'CRITICAL') {
            data.cell.styles.textColor = [180, 20, 20];
          } else {
            data.cell.styles.textColor = [180, 110, 0];
          }
        }
      },
      margin: { left: 14, right: 14 }
    });
    y = (doc as any).lastAutoTable.finalY + 8;
  }

  // Page 2: Second Schedule 21 Checklist Table
  doc.addPage();
  y = 16;
  doc.setFillColor(primaryGreen[0], primaryGreen[1], primaryGreen[2]);
  doc.rect(0, 0, pageWidth, 4, 'F');

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('3. SECOND SCHEDULE CHECKLIST - ACT NO. 30 OF 2022 (ALL 21 STATUTORY ITEMS)', 14, y);
  y += 5;

  const checklistRows = report.secondScheduleChecklist.map(item => [
    item.itemNumber.toString(),
    item.title,
    item.status,
    item.quotedText && item.quotedText !== 'None found' ? `Ref: ${item.clauseReference}\n"${item.quotedText.substring(0, 85)}${item.quotedText.length > 85 ? '...' : ''}"` : 'None quoted in draft',
    item.status === 'PRESENT' ? 'Fully compliant with Second Schedule.' : item.suggestedWording.substring(0, 120) + '...'
  ]);

  autoTable(doc, {
    startY: y,
    head: [['#', 'Statutory Matter', 'Status', 'Quoted Clause in Constitution', 'Suggested Legal Model Clause']],
    body: checklistRows,
    theme: 'grid',
    headStyles: {
      fillColor: [15, 81, 50],
      textColor: [255, 255, 255],
      fontSize: 7.5,
      fontStyle: 'bold'
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 38, fontStyle: 'bold' },
      2: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: 54 },
      4: { cellWidth: 62 }
    },
    bodyStyles: {
      fontSize: 6.8,
      cellPadding: 2
    },
    didParseCell: (data) => {
      if (data.column.index === 2 && data.section === 'body') {
        if (data.cell.raw === 'PRESENT') {
          data.cell.styles.textColor = [20, 120, 60];
        } else if (data.cell.raw === 'PARTIAL') {
          data.cell.styles.textColor = [190, 110, 0];
        } else {
          data.cell.styles.textColor = [200, 20, 20];
        }
      }
    },
    margin: { left: 14, right: 14 }
  });

  y = (doc as any).lastAutoTable.finalY + 8;

  // Check if we need a new page for signatures
  if (y > pageHeight - 55) {
    doc.addPage();
    y = 20;
  }

  // Official Endorsement and Stamp Block
  doc.setFillColor(252, 252, 250);
  doc.setDrawColor(primaryGreen[0], primaryGreen[1], primaryGreen[2]);
  doc.setLineWidth(0.4);
  doc.rect(14, y, pageWidth - 28, 38, 'FD');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text('OFFICIAL VERDICT & SUB-COUNTY SOCIAL DEVELOPMENT ENDORSEMENT', 18, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Official Recommendation: ${report.officialVerdict}`, 18, y + 12);
  doc.text('Inspecting Officer: Sub-County Social Development Officer (SCSDO)', 18, y + 18);
  doc.text(`Date of Audit: ${new Date(report.auditTimestamp).toLocaleString('en-KE')}`, 18, y + 24);
  doc.text('Signature: ________________________________', 18, y + 32);

  // Rubber Stamp Box
  doc.setDrawColor(180, 180, 180);
  doc.rect(pageWidth - 75, y + 5, 55, 28, 'S');
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'italic');
  doc.text('Official Sub-County Office Stamp', pageWidth - 70, y + 18);

  y += 42;

  // Personal Data Protection Notice (Mandatory by Kenya Data Protection Act 2019)
  doc.setFontSize(6.8);
  doc.setTextColor(100, 100, 100);
  doc.text('DATA PROTECTION NOTICE (KENYA DATA PROTECTION ACT NO. 24 OF 2019):', 14, y);
  y += 3.5;
  const dpNotice = 'National Identity Numbers, phone numbers, and member biographical data are sensitive personal data processed solely for official statutory compliance verification. Documents are not stored or retained beyond the active audit session.';
  const dpLines = doc.splitTextToSize(dpNotice, pageWidth - 28);
  doc.text(dpLines, 14, y);

  // Add Page Numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(120, 120, 120);
    doc.text(`Page ${p} of ${totalPages} - ${report.groupName} Compliance Audit Report`, pageWidth / 2, pageHeight - 6, { align: 'center' });
  }

  // Save PDF
  const cleanName = report.groupName.replace(/[^a-zA-Z0-9]/g, '_');
  doc.save(`Compliance_Audit_Report_${cleanName}.pdf`);
}
