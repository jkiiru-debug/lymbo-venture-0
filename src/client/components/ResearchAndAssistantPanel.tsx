import React, { useState } from 'react';
import {
  Bot,
  Download,
  ExternalLink,
  FileUp,
  Globe,
  Send,
} from 'lucide-react';
import type {
  AiAssistantReply,
  FullEvaluationBundle,
  ResearchEntry,
} from '../../shared/types.ts';
import { ProvenanceBadge } from './ProvenanceBadge.tsx';

export function ExportDeliverablesPanel({ bundle }: { bundle: FullEvaluationBundle }) {
  const { project } = bundle;
  const formats: Array<{ ext: string; label: string; desc: string }> = [
    { ext: 'step', label: 'STEP (ISO-10303-21)', desc: 'Neutral parametric assembly solid exchange for SolidWorks, Fusion, Onshape.' },
    { ext: 'iges', label: 'IGES 5.3', desc: 'Legacy surface/wireframe CAD exchange file.' },
    { ext: 'glb', label: 'glTF 2.0 Binary (.glb)', desc: 'Real binary 3D mesh for web viewers, AR, and product reviews.' },
    { ext: 'ifc', label: 'IFC4 BIM Model', desc: 'Building Information Modeling file for Revit, Tekla, and civil coordination.' },
    { ext: 'json', label: 'Full Engineering Spec Bundle', desc: 'Complete parameters, material tables, calculations, and FEA JSON.' },
  ];

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            CAD, BIM &amp; Specification Exports
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Download deterministic geometry and engineering documentation for Revision v{project.activeRevision}.
          </p>
        </div>
        <ProvenanceBadge kind="cad_interference" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {formats.map((f) => (
          <a
            key={f.ext}
            href={`/api/projects/${encodeURIComponent(project.id)}/export/${f.ext}`}
            download
            className="rounded-md border border-slate-200 dark:border-slate-800 p-3 hover:border-blue-500 dark:hover:border-blue-500 transition-colors flex flex-col justify-between bg-slate-50/40 dark:bg-slate-950/40"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{f.label}</span>
                <Download className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{f.desc}</p>
            </div>
            <div className="mt-2 text-[11px] font-mono text-blue-700 dark:text-blue-400">
              Download .{f.ext}
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}

export function ResearchAndAssistantPanel({
  bundle,
  researchEntries,
  assistantHistory,
  assistantLoading,
  assistantError,
  researchLoading,
  researchError,
  onUploadDocument,
  onRunWebResearch,
  onAskAssistant,
}: {
  bundle: FullEvaluationBundle;
  researchEntries: ResearchEntry[];
  assistantHistory: Array<{ question: string; reply: AiAssistantReply }>;
  assistantLoading: boolean;
  assistantError: string | null;
  researchLoading: boolean;
  researchError: string | null;
  onUploadDocument: (title: string, content: string) => void;
  onRunWebResearch: (query: string) => void;
  onAskAssistant: (question: string) => void;
}) {
  const [docTitle, setDocTitle] = useState('Customer Load & Material Spec');
  const [docContent, setDocContent] = useState('');
  const [webQuery, setWebQuery] = useState('');
  const [aiQuestion, setAiQuestion] = useState('');

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocTitle(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDocContent(reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Document & Cited Internet Research */}
      <div className="lg:col-span-6 space-y-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileUp className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Specification Document Parser
              </h3>
            </div>
            <ProvenanceBadge kind="uploaded_document" />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!docContent.trim()) return;
              onUploadDocument(docTitle.trim() || 'Specification', docContent);
              setDocContent('');
            }}
            className="space-y-2"
          >
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="Document title"
                className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
              />
              <label className="cursor-pointer rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">
                Load .txt/.csv/.md
                <input type="file" accept=".txt,.csv,.md,.json" onChange={handleFilePick} className="sr-only" />
              </label>
            </div>
            <textarea
              rows={3}
              value={docContent}
              onChange={(e) => setDocContent(e.target.value)}
              placeholder="Paste spec text (e.g., 'Max tip load 2400 N, 6061-T6 Aluminum, SF 2.0, ASME Y14.5, tolerance ±0.1 mm')..."
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
            />
            <button
              type="submit"
              disabled={!docContent.trim()}
              className="rounded-md bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-medium"
            >
              Parse &amp; Extract Engineering Specs
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-teal-600" />
                <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Cited Engineering Web Research
                </h4>
              </div>
              <ProvenanceBadge kind="web_research" />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!webQuery.trim()) return;
                onRunWebResearch(webQuery.trim());
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={webQuery}
                onChange={(e) => setWebQuery(e.target.value)}
                placeholder={`Search ${bundle.project.discipline} standards or material datasheets...`}
                className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={researchLoading || !webQuery.trim()}
                className="rounded-md bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-medium whitespace-nowrap"
              >
                {researchLoading ? 'Searching...' : 'Search'}
              </button>
            </form>
            {researchError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{researchError}</p>
            )}
          </div>

          {/* Saved Research Log */}
          {researchEntries.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5 max-h-72 overflow-y-auto">
              {researchEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-md border border-slate-200 dark:border-slate-800 p-2.5 bg-slate-50/60 dark:bg-slate-950/60 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {entry.title}
                    </span>
                    <ProvenanceBadge kind={entry.provenance} />
                  </div>
                  {entry.extractedSpecs.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {entry.extractedSpecs.map((sp, idx) => (
                        <div key={idx} className="truncate">
                          <span className="text-slate-500">{sp.field}:</span> {sp.value}
                        </div>
                      ))}
                    </div>
                  )}
                  {entry.kind === 'web' && (
                    <p className="text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                      {entry.content}
                    </p>
                  )}
                  {entry.citations.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {entry.citations.map((c, idx) => (
                        <a
                          key={idx}
                          href={c.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span className="truncate max-w-[200px]">{c.title}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Traceable AI Engineering Assistant */}
      <div className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-violet-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Traceable Engineering Assistant
              </h3>
            </div>
            <ProvenanceBadge kind="ai_suggestion" />
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
            Explains your deterministic results in plain language and suggests physical parameter adjustments. Strictly grounded on your active calculation run — never invents safety factors or overrides standards checks.
          </p>

          <div className="flex flex-wrap gap-1.5 mb-3">
            {[
              'Explain the governing failure mode in plain English',
              'How can I reduce mass without dropping below target SF?',
              'Which DFM rule is closest to its limit?',
            ].map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => onAskAssistant(prompt)}
                disabled={assistantLoading}
                className="rounded border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
              >
                {prompt}
              </button>
            ))}
          </div>

          <div className="space-y-3 max-h-72 overflow-y-auto mb-3">
            {assistantHistory.length === 0 && (
              <div className="rounded border border-dashed border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 text-center">
                Ask a question about stresses, deflections, material trade-offs, or DFM readiness.
              </div>
            )}
            {assistantHistory.map((item, idx) => (
              <div
                key={idx}
                className="rounded-md border border-slate-200 dark:border-slate-800 p-3 space-y-2 bg-slate-50/50 dark:bg-slate-950/50"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Q: {item.question}
                </div>
                <div className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                  {item.reply.answer}
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="font-mono tabular-nums">
                    Cited run: SF {item.reply.citedRunSummary.minSafetyFactor} · Peak {item.reply.citedRunSummary.peakStressMPa} MPa · {item.reply.citedRunSummary.massKg} kg
                  </span>
                  <ProvenanceBadge kind="ai_suggestion" />
                </div>
                <p className="text-[11px] text-violet-700 dark:text-violet-300">
                  {item.reply.guardrailNotice}
                </p>
              </div>
            ))}
          </div>

          {assistantError && (
            <div className="mb-3 rounded border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/50 p-2.5 text-xs text-amber-900 dark:text-amber-200">
              {assistantError}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!aiQuestion.trim()) return;
            onAskAssistant(aiQuestion.trim());
            setAiQuestion('');
          }}
          className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-800"
        >
          <input
            type="text"
            value={aiQuestion}
            onChange={(e) => setAiQuestion(e.target.value)}
            placeholder="Ask the grounded Engineering Assistant..."
            className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
          />
          <button
            type="submit"
            disabled={assistantLoading || !aiQuestion.trim()}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-medium whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{assistantLoading ? 'Thinking...' : 'Ask'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
