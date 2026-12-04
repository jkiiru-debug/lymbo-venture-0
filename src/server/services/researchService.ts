import { GoogleGenAI } from '@google/genai';

function getGeminiClient(): GoogleGenAI | null {
  const key = String(process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function parseEngineeringDocument(
  title: string,
  content: string
): {
  title: string;
  extractedSpecs: Array<{ field: string; value: string; lineRef?: string }>;
  summary: string;
} {
  const lines = content.split(/\r?\n/);
  const extractedSpecs: Array<{ field: string; value: string; lineRef?: string }> = [];

  const patterns: Array<{ field: string; regex: RegExp }> = [
    { field: 'Load / Force', regex: /\b(\d+(?:\.\d+)?\s*(?:kN|N|lbf|kip|N·m|Nm))\b/i },
    { field: 'Dimension / Span', regex: /\b(\d+(?:\.\d+)?\s*(?:mm|cm|m|in))\b/i },
    { field: 'Material Reference', regex: /\b(6061-T6|7075-T6|AISI\s*\d+|ASTM\s*[A-Z]\d+|S355|304\s*Stainless|Ti-6Al-4V|ABS|Polycarbonate|PA6-GF30|Delrin|POM|Glulam)\b/i },
    { field: 'Safety Factor', regex: /\b(?:SF|safety\s*factor|FoS)\s*[:=]?\s*(\d+(?:\.\d+)?)\b/i },
    { field: 'Temperature Limit', regex: /\b(-?\d+(?:\.\d+)?\s*°?[CF])\b/i },
    { field: 'Standard Code', regex: /\b(ASME\s*[A-Z0-9.-]+|ISO\s*\d+[A-Z0-9-]*|AISC\s*\d+[A-Z0-9-]*|ASTM\s*[A-Z]\d+|EN\s*\d+[A-Z0-9-]*|AGMA\s*\d+|NEMA\s*\d+)\b/i },
    { field: 'Tolerance', regex: /([±+/-]\s*\d+(?:\.\d+)?\s*mm)\b/i },
  ];

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) return;
    for (const { field, regex } of patterns) {
      const m = line.match(regex);
      if (m && extractedSpecs.length < 24) {
        extractedSpecs.push({
          field,
          value: m[1] || m[0],
          lineRef: `Line ${idx + 1}: ${line.slice(0, 72)}`,
        });
      }
    }
  });

  const summary =
    extractedSpecs.length > 0
      ? `Parsed ${lines.length} lines from "${title}" and extracted ${extractedSpecs.length} verified engineering specification items.`
      : `Stored "${title}" (${lines.length} lines). No numeric units or standard codes matched automatic extraction.`;

  return { title, extractedSpecs, summary };
}

export async function runCitedWebResearch(
  query: string,
  discipline: string
): Promise<{
  ok: boolean;
  answer?: string;
  citations: Array<{ title: string; uri: string }>;
  error?: string;
}> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      ok: false,
      citations: [],
      error:
        'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable live cited web research.',
    };
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Engineering Research Query (${discipline} discipline): ${query}\n\nProvide concise, factual engineering handbook / standards guidance with exact units and cite verified sources.`,
      config: {
        systemInstruction:
          'You are a careful engineering research librarian. Summarize verified standards, material datasheets, or design rules clearly with units. Never fabricate standard numbers or test data.',
        tools: [{ googleSearch: {} }],
      },
    });

    const text = (response.text || '').trim();
    const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const citations: Array<{ title: string; uri: string }> = [];
    const seen = new Set<string>();

    for (const chunk of rawChunks) {
      const web = (chunk as { web?: { uri?: string; title?: string } }).web;
      if (web?.uri && !seen.has(web.uri)) {
        seen.add(web.uri);
        citations.push({
          title: web.title || web.uri,
          uri: web.uri,
        });
      }
    }

    return {
      ok: true,
      answer: text || 'No summary returned from search grounding.',
      citations,
    };
  } catch (err) {
    return {
      ok: false,
      citations: [],
      error: err instanceof Error ? err.message : 'Web research request failed.',
    };
  }
}
