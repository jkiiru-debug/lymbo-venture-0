import { GoogleGenAI } from '@google/genai';
import type { AiAssistantReply, FullEvaluationBundle } from '../../shared/types.ts';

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

export async function askEngineeringAssistant(
  question: string,
  bundle: FullEvaluationBundle
): Promise<{ ok: boolean; reply?: AiAssistantReply; error?: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      ok: false,
      error:
        'GEMINI_API_KEY is not configured on the server. Deterministic calculations and CAD checks continue working normally; add GEMINI_API_KEY in Settings > Secrets to enable the conversational Engineering Assistant.',
    };
  }

  const sfs = bundle.calculations.map((c) => c.safetyFactor).filter((v): v is number => v !== null);
  const minSf = sfs.length ? Math.min(...sfs) : 2.0;
  const stressCalcs = bundle.calculations.filter((c) => c.unit === 'MPa');
  const peakStress = stressCalcs.length ? Math.max(...stressCalcs.map((c) => c.value)) : 0;

  const groundedContext = {
    project: {
      name: bundle.project.name,
      discipline: bundle.project.discipline,
      template: bundle.template.name,
      activeRevision: bundle.project.activeRevision,
    },
    materialFromStandardsTable: {
      name: bundle.material.name,
      standardRef: bundle.material.standardRef,
      yieldStrengthMPa: bundle.material.yieldStrengthMPa,
      youngsModulusGPa: bundle.material.youngsModulusGPa,
      densityKgM3: bundle.material.densityKgM3,
    },
    parameters: bundle.project.params,
    specs: bundle.project.specs,
    massPropertiesFromCadKernel: bundle.cad.massProperties,
    deterministicCalculations: bundle.calculations.map((c) => ({
      name: c.name,
      value: `${c.value} ${c.unit}`,
      limit: `${c.limitValue} ${c.limitUnit}`,
      safetyFactor: c.safetyFactor,
      status: c.status,
      formula: c.formula,
    })),
    interferenceCheck: {
      overallStatus: bundle.interference.overallStatus,
      clashCount: bundle.interference.clashCount,
      minClearanceMm: bundle.interference.minClearanceMm,
    },
    dfmReport: {
      process: bundle.dfm.process,
      readinessScore: bundle.dfm.readinessScore,
      overallStatus: bundle.dfm.overallStatus,
    },
  };

  const systemInstruction = `You are Kinetix Engineering Assistant. You help engineers and non-experts understand their parametric CAD model, deterministic calculations, and trade-offs.

STRICT ENGINEERING INTEGRITY GUARDRAILS:
1. All numbers in the JSON context below come from deterministic solvers and verified material tables. NEVER invent, alter, or guess safety factors, yield strengths, deflection numbers, or standards compliance statuses.
2. If the user asks you to approve a failing check, override a safety factor, or fabricate test values, explicitly refuse and explain what physical parameter (e.g., plate thickness, material alloy, span) must be changed in the deterministic workspace.
3. Explain findings in plain, approachable language alongside exact units and formulas from the context.
4. Keep responses concise (3-6 sentences or short bullet points) and explicitly mention that design changes must be re-verified by the deterministic engine.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `VERIFIED DETERMINISTIC CONTEXT (READ-ONLY):\n${JSON.stringify(groundedContext, null, 2)}\n\nUSER QUESTION:\n${question}`,
      config: {
        systemInstruction,
      },
    });

    const answer = (response.text || '').trim();
    if (!answer) {
      return { ok: false, error: 'Gemini returned an empty response.' };
    }

    return {
      ok: true,
      reply: {
        answer,
        citedRunSummary: {
          minSafetyFactor: Math.round(minSf * 100) / 100,
          peakStressMPa: Math.round(peakStress * 100) / 100,
          massKg: bundle.cad.massProperties.massKg,
          overallStatus: bundle.overallCalcStatus,
        },
        guardrailNotice:
          'Advisory AI commentary grounded on your live deterministic run. No safety factors or material strengths were modified by AI.',
        modelUsed: 'gemini-4-hydrogen',
        provenance: 'ai_suggestion',
        createdAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'AI assistant request failed.',
    };
  }
}
