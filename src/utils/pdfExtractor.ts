// Client-side PDF text extraction using pdfjs-dist
import * as pdfjsLib from 'pdfjs-dist';

// Configure Vite-compatible worker URL for pdfjs-dist
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

/**
 * Extracts all readable text content from a PDF File or ArrayBuffer.
 * Never guesses text on scanned image-only PDFs — returns empty string if no text layer exists
 * so the caller can flag it or route the PDF/image to Gemini multimodal vision.
 */
export async function extractTextFromPdfFile(file: File): Promise<{
  text: string;
  pageCount: number;
  hasTextLayer: boolean;
}> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const pageTexts: string[] = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;

    for (const item of content.items as any[]) {
      const str = item.str || '';
      const transform = item.transform;
      const y = transform ? transform[5] : null;

      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = str;
      } else {
        currentLine += (currentLine && str && !currentLine.endsWith(' ') && !str.startsWith(' ') ? ' ' : '') + str;
      }
      if (y !== null) lastY = y;
    }
    if (currentLine.trim()) lines.push(currentLine.trim());
    pageTexts.push(lines.join('\n'));
  }

  const fullText = pageTexts.join('\n\n').trim();
  return {
    text: fullText,
    pageCount: pdf.numPages,
    hasTextLayer: fullText.length > 30
  };
}
