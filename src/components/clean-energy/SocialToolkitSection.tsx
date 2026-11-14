import React, { useState } from 'react';
import { Copy, Check, Share2, Download } from 'lucide-react';
import {
  SOCIAL_MEDIA_POST_COPY,
  SOCIAL_POST_SHORT_X,
  downloadCampaignPosterPdf
} from '../../data/cleanEnergyCampaign';

type PlatformPreview = 'whatsapp' | 'instagram' | 'x';

export const SocialToolkitSection: React.FC = () => {
  const [platform, setPlatform] = useState<PlatformPreview>('instagram');
  const [copied, setCopied] = useState(false);

  const activeCopy = platform === 'x' ? SOCIAL_POST_SHORT_X : SOCIAL_MEDIA_POST_COPY;

  const handleCopyPost = async () => {
    try {
      await navigator.clipboard.writeText(activeCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = activeCopy;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(SOCIAL_MEDIA_POST_COPY)}`;

  const platformLabels: { id: PlatformPreview; label: string }[] = [
    { id: 'instagram', label: 'Instagram & Facebook' },
    { id: 'whatsapp', label: 'WhatsApp & Groups' },
    { id: 'x', label: 'X (Concise Format)' }
  ];

  return (
    <section id="share" className="py-16 sm:py-20 bg-[#F8FAF7] border-b border-stone-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left column: Toolkit context & downloads */}
          <div className="lg:col-span-5">
            <p className="text-xs font-medium uppercase tracking-wide text-[#0D4A2E] mb-2">
              Amplify the Message
              <span className="mx-2 text-stone-400" aria-hidden="true">·</span>
              Campaign Toolkit
            </p>
            <h2
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141A16] mb-4"
              style={{ textWrap: 'balance' }}
            >
              Social Media Post &amp; Printable Flyer
            </h2>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed mb-6">
              Copy the ready-to-share campaign post for your school environment club, community WhatsApp group, or social timeline. You can also download the one-page A4 campaign poster to print or share offline.
            </p>

            <div className="space-y-3 pt-4 border-t border-stone-200">
              <div className="text-xs text-stone-500">Campaign Hashtags</div>
              <p className="font-mono text-xs sm:text-sm font-medium text-[#0D4A2E]">
                #CleanEnergyKenya · #RenewableEnergy · #GoGreen · #ClimateAction
              </p>
            </div>

            <div className="mt-7 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={downloadCampaignPosterPdf}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-sm font-semibold text-stone-800 bg-white hover:bg-stone-50 border border-stone-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#0D4A2E]" aria-hidden="true" />
                <span>Download Campaign Poster (PDF)</span>
              </button>
            </div>
          </div>

          {/* Right column: Interactive Post Preview & Copy/Share controls */}
          <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-200 mb-5">
              <div
                role="tablist"
                aria-label="Social post format preview"
                className="inline-flex flex-wrap gap-1 p-1 bg-stone-100 rounded-lg"
              >
                {platformLabels.map(tab => {
                  const isActive = platform === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setPlatform(tab.id)}
                      className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-white text-[#0D4A2E] shadow-xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <span className="font-mono text-xs text-stone-500 tabular-nums">
                {activeCopy.length} chars
              </span>
            </div>

            <div className="bg-[#F8FAF7] border border-stone-200 rounded-lg p-5 mb-6">
              <pre className="whitespace-pre-wrap font-sans text-sm text-stone-800 leading-relaxed">
                {activeCopy}
              </pre>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleCopyPost}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-[#0D4A2E] hover:bg-[#093621] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Copied to Clipboard</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    <span>Copy Post Text</span>
                  </>
                )}
              </button>

              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-sm font-semibold text-stone-800 bg-white hover:bg-stone-50 border border-stone-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Share2 className="w-4 h-4 text-[#0D4A2E]" aria-hidden="true" />
                <span>Share via WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
