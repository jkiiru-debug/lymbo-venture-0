import React from 'react';
import { ArrowRight } from 'lucide-react';
import { CAMPAIGN_ASSETS } from '../../data/cleanEnergyCampaign';
import { CampaignImage } from './CampaignImage';

interface HeroSectionProps {
  pledgeCount: number;
  onExploreActions: () => void;
  onJumpToShare: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  pledgeCount,
  onExploreActions,
  onJumpToShare
}) => {
  return (
    <section id="top" className="pt-10 pb-12 sm:pt-14 sm:pb-16 border-b border-stone-200 bg-white">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        {/* Two-column editorial split with equal-height media frame */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-1">
            <div>
              <p className="text-xs font-medium tracking-wide uppercase text-[#0D4A2E] mb-4">
                Kenya Youth Clean Energy Campaign
                <span className="mx-2 text-stone-400" aria-hidden="true">·</span>
                Solar, Wind &amp; Geothermal
              </p>

              <h1
                className="font-display font-bold tracking-tight text-[#141A16] leading-[1.08] mb-5"
                style={{
                  fontSize: 'clamp(2.25rem, 4vw, 3.5rem)',
                  textWrap: 'balance'
                }}
              >
                Powering Kenya&apos;s Future Through Clean Energy
              </h1>

              <p className="text-base sm:text-lg text-stone-600 leading-relaxed max-w-xl mb-6">
                From solar power to geothermal energy, Kenya has enormous opportunities to build a cleaner, climate-resilient economy. Young people are central partners in shaping an energy-secure future.
              </p>

              <p className="text-sm font-semibold text-[#0D4A2E] mb-8">
                One generation. One environment. One sustainable future.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onExploreActions}
                className="inline-flex items-center gap-2 min-h-[44px] px-6 py-2.5 text-sm font-semibold text-white bg-[#0D4A2E] hover:bg-[#093621] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D4A2E]"
              >
                <span>Explore 3 Youth Actions</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onJumpToShare}
                className="inline-flex items-center min-h-[44px] px-4 py-2 text-sm font-semibold text-stone-800 hover:text-[#0D4A2E] underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                View Social Media Toolkit
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <figure className="relative h-full min-h-[260px] sm:min-h-[340px] rounded-xl overflow-hidden border border-stone-200 bg-stone-100">
              <CampaignImage
                src={CAMPAIGN_ASSETS.heroImage}
                alt="Kenyan renewable energy technicians inspecting solar arrays across green Rift Valley hills with wind turbines on the horizon"
                fallbackTitle="Solar & Wind Energy Across Kenya's Rift Valley"
                className="w-full h-full lg:h-full object-cover"
              />
              <div
                className="absolute inset-x-0 bottom-0 p-4 sm:p-5 bg-gradient-to-t from-black/80 via-black/40 to-transparent"
                aria-hidden="false"
              >
                <figcaption className="text-xs sm:text-sm text-white/95 font-medium">
                  Solar and wind infrastructure in Kenya&apos;s Rift Valley corridor
                  <span className="mx-2 text-white/60" aria-hidden="true">·</span>
                  Clean power for homes, schools, and industry
                </figcaption>
              </div>
            </figure>
          </div>
        </div>

        {/* Full-width 4-column campaign metrics strip below hero split */}
        <div className="mt-10 pt-8 border-t border-stone-200 grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <div className="text-xs text-stone-500 mb-1">Core Clean Sources</div>
            <div className="font-mono text-lg sm:text-xl font-semibold text-[#141A16] tabular-nums">
              Solar · Wind · Geothermal
            </div>
          </div>

          <div>
            <div className="text-xs text-stone-500 mb-1">Youth Action Roadmap</div>
            <div className="font-mono text-lg sm:text-xl font-semibold text-[#141A16] tabular-nums">
              3 Practical Steps
            </div>
          </div>

          <div>
            <div className="text-xs text-stone-500 mb-1">County Coverage</div>
            <div className="font-mono text-lg sm:text-xl font-semibold text-[#141A16] tabular-nums">
              47 Kenyan Counties
            </div>
          </div>

          <div>
            <div className="text-xs text-stone-500 mb-1">Youth Action Pledges</div>
            <div className="font-mono text-lg sm:text-xl font-semibold text-[#0D4A2E] tabular-nums">
              {pledgeCount} Recorded
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
