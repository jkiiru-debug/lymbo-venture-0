import React, { useState } from 'react';
import { Check } from 'lucide-react';
import {
  PRACTICAL_ACTIONS,
  PracticalAction
} from '../../data/cleanEnergyCampaign';
import { CampaignImage } from './CampaignImage';

interface PracticalActionsSectionProps {
  selectedActions: PracticalAction['id'][];
  onToggleAction: (id: PracticalAction['id']) => void;
  onProceedToPledge: () => void;
}

type ActionFilter = 'all' | PracticalAction['category'];

export const PracticalActionsSection: React.FC<PracticalActionsSectionProps> = ({
  selectedActions,
  onToggleAction,
  onProceedToPledge
}) => {
  const [filter, setFilter] = useState<ActionFilter>('all');

  const visibleActions =
    filter === 'all'
      ? PRACTICAL_ACTIONS
      : PRACTICAL_ACTIONS.filter(item => item.category === filter);

  const filterTabs: { id: ActionFilter; label: string }[] = [
    { id: 'all', label: 'All Actions (3)' },
    { id: 'home-school', label: 'At Home & School' },
    { id: 'community', label: 'In Your Community' },
    { id: 'digital', label: 'Digital Advocacy' }
  ];

  return (
    <section id="actions" className="py-16 sm:py-20 bg-white border-b border-stone-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-wide text-[#0D4A2E] mb-2">
              Youth Roadmap
              <span className="mx-2 text-stone-400" aria-hidden="true">·</span>
              Three Practical Steps
            </p>
            <h2
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141A16]"
              style={{ textWrap: 'balance' }}
            >
              Three Practical Actions for Young People
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Filter practical actions"
              className="inline-flex flex-wrap gap-1 p-1 bg-stone-100 rounded-lg"
            >
              {filterTabs.map(tab => {
                const isActive = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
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
          </div>
        </div>

        <div className="space-y-8">
          {visibleActions.map((action) => {
            const isSelected = selectedActions.includes(action.id);
            const hasImage = Boolean(action.imageUrl);

            return (
              <article
                key={action.id}
                className="bg-[#F8FAF7] border border-stone-200 rounded-xl overflow-hidden"
              >
                <div
                  className={`grid grid-cols-1 ${
                    hasImage ? 'lg:grid-cols-12 items-stretch' : ''
                  }`}
                >
                  <div
                    className={`${
                      hasImage ? 'lg:col-span-7' : ''
                    } p-6 sm:p-8 flex flex-col justify-between`}
                  >
                    <div>
                      <div className="text-xs text-stone-500 mb-2">
                        <span className="font-mono font-semibold text-[#0D4A2E] tabular-nums">
                          Action {action.number}
                        </span>
                        <span className="mx-2 text-stone-300" aria-hidden="true">·</span>
                        <span>{action.categoryLabel}</span>
                      </div>

                      <h3 className="font-display text-xl sm:text-2xl font-bold text-[#141A16] mb-3">
                        {action.title}
                      </h3>

                      <p className="text-sm sm:text-base text-stone-700 leading-relaxed mb-6 max-w-2xl">
                        {action.summary}
                      </p>

                      <div className="pt-4 border-t border-stone-200/80 mb-6">
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-stone-500 mb-3">
                          How to Put This Into Practice
                        </h4>
                        <ul className="space-y-2.5 text-sm text-stone-700">
                          {action.checklistSteps.map((step, idx) => (
                            <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                              <span className="font-mono text-xs font-semibold text-[#0D4A2E] mt-1 tabular-nums shrink-0">
                                0{idx + 1}.
                              </span>
                              <span>{step}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-stone-200/80">
                      <button
                        type="button"
                        onClick={() => onToggleAction(action.id)}
                        aria-pressed={isSelected}
                        className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-sm font-semibold rounded-lg border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                          isSelected
                            ? 'bg-[#0D4A2E] text-white border-[#0D4A2E]'
                            : 'bg-white text-stone-800 border-stone-300 hover:border-[#0D4A2E] hover:text-[#0D4A2E]'
                        }`}
                      >
                        <Check
                          className={`w-4 h-4 ${isSelected ? 'opacity-100' : 'opacity-40'}`}
                          aria-hidden="true"
                        />
                        <span>{isSelected ? 'Added to My Pledge' : 'Select This Action'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={onProceedToPledge}
                        className="text-xs sm:text-sm font-semibold text-[#0D4A2E] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer py-2"
                      >
                        Record in Pledge Form ({selectedActions.length}/3 selected)
                      </button>
                    </div>
                  </div>

                  {hasImage && action.imageUrl && (
                    <figure className="lg:col-span-5 flex flex-col bg-stone-100 border-t lg:border-t-0 lg:border-l border-stone-200">
                      <div className="flex-1 min-h-[220px] sm:min-h-[260px] overflow-hidden">
                        <CampaignImage
                          src={action.imageUrl}
                          alt={action.imageAlt || action.title}
                          fallbackTitle={action.title}
                          className="w-full h-full lg:h-full object-cover"
                        />
                      </div>
                      {action.imageCaption && (
                        <figcaption className="px-5 py-3 text-xs text-stone-600 bg-white border-t border-stone-200">
                          {action.imageCaption}
                        </figcaption>
                      )}
                    </figure>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
