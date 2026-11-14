import React, { useState } from 'react';
import {
  CAMPAIGN_ASSETS,
  CAMPAIGN_KEY_MESSAGES,
  KENYA_ENERGY_SOURCES,
  EnergySourceProfile
} from '../../data/cleanEnergyCampaign';
import { CampaignImage } from './CampaignImage';

export const KeyMessagesSection: React.FC = () => {
  const [selectedSourceId, setSelectedSourceId] = useState<EnergySourceProfile['id']>('geothermal');

  const activeSource =
    KENYA_ENERGY_SOURCES.find(s => s.id === selectedSourceId) || KENYA_ENERGY_SOURCES[0];

  return (
    <section id="messages" className="py-16 sm:py-20 bg-[#F8FAF7] border-b border-stone-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-medium uppercase tracking-wide text-[#0D4A2E] mb-2">
            Campaign Pillars
            <span className="mx-2 text-stone-400" aria-hidden="true">·</span>
            Key Messages
          </p>
          <h2
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141A16]"
            style={{ textWrap: 'balance' }}
          >
            Why Clean Energy Matters for Every Kenyan Community
          </h2>
        </div>

        {/* Asymmetric bento layout featuring the 3 key messages + Olkaria geothermal figure */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 grid grid-cols-1 gap-5">
            {CAMPAIGN_KEY_MESSAGES.map((msg) => (
              <article
                key={msg.id}
                className="bg-white border border-stone-200 rounded-xl p-6 sm:p-7 flex flex-col justify-between"
              >
                <div>
                  <div className="text-xs font-medium text-stone-500 mb-2">
                    <span className="font-mono font-semibold text-[#0D4A2E] tabular-nums">
                      {msg.index}.
                    </span>
                    <span className="mx-2 text-stone-300" aria-hidden="true">/</span>
                    <span>{msg.focusArea}</span>
                  </div>

                  <h3 className="font-display text-lg sm:text-xl font-semibold text-[#141A16] mb-2.5">
                    {msg.title}
                  </h3>

                  <p className="text-sm sm:text-base text-stone-600 leading-relaxed mb-3">
                    {msg.body}
                  </p>
                </div>

                <p className="text-xs sm:text-sm font-medium text-[#0D4A2E] pt-3 border-t border-stone-100">
                  {msg.impactNote}
                </p>
              </article>
            ))}
          </div>

          <div className="lg:col-span-5 flex flex-col gap-6">
            <figure className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="aspect-[4/3] bg-stone-100 overflow-hidden">
                <CampaignImage
                  src={CAMPAIGN_ASSETS.geothermalImage}
                  alt="Clean geothermal steam rising at sunrise in Kenya's Rift Valley surrounded by green acacia trees"
                  fallbackTitle="Geothermal Steam & Clean Power in Kenya's Rift Valley"
                  className="w-full h-full object-cover"
                />
              </div>
              <figcaption className="p-5 text-xs sm:text-sm text-stone-600 leading-relaxed">
                <span className="font-semibold text-[#141A16]">Clean Generation in Practice</span>
                <span className="mx-2 text-stone-300" aria-hidden="true">·</span>
                Kenya&apos;s geothermal stations and solar parks replace fossil-fuel imports while expanding clean electricity access across rural and urban wards.
              </figcaption>
            </figure>

            {/* Interactive Kenya Energy Mix Explorer */}
            <div
              id="sources"
              className="bg-white border border-stone-200 rounded-xl p-6 flex-1 flex flex-col justify-between"
            >
              <div>
                <h3 className="font-display text-base sm:text-lg font-semibold text-[#141A16] mb-3">
                  Explore Kenya&apos;s Renewable Mix
                </h3>

                <div
                  role="tablist"
                  aria-label="Kenya renewable energy sources"
                  className="inline-flex flex-wrap gap-1 p-1 bg-stone-100 rounded-lg mb-5"
                >
                  {KENYA_ENERGY_SOURCES.map((source) => {
                    const isActive = source.id === activeSource.id;
                    return (
                      <button
                        key={source.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setSelectedSourceId(source.id)}
                        className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                          isActive
                            ? 'bg-white text-[#0D4A2E] shadow-xs'
                            : 'text-stone-600 hover:text-stone-900'
                        }`}
                      >
                        {source.name}
                      </button>
                    );
                  })}
                </div>

                <div role="tabpanel" className="space-y-3">
                  <div className="text-xs text-stone-500">
                    {activeSource.regionExample}
                    <span className="mx-2 text-stone-300" aria-hidden="true">·</span>
                    {activeSource.roleInKenya}
                  </div>

                  <p className="text-sm text-stone-700 leading-relaxed">
                    {activeSource.description}
                  </p>
                </div>
              </div>

              <dl className="mt-5 pt-4 border-t border-stone-100 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-stone-500 mb-0.5">{activeSource.keyMetricLabel}</dt>
                  <dd className="font-mono font-semibold text-[#141A16] tabular-nums">
                    {activeSource.keyMetricValue}
                  </dd>
                </div>
                <div>
                  <dt className="text-stone-500 mb-0.5">Youth Pathways</dt>
                  <dd className="font-medium text-stone-800">{activeSource.youthOpportunity}</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
