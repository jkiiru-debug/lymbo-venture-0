import React from 'react';

export const CampaignFooter: React.FC = () => {
  return (
    <footer className="bg-[#141A16] text-stone-300 py-10 border-t border-stone-800">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div>
          <div className="font-display text-base font-bold text-white mb-1">
            Powering Kenya&apos;s Future Through Clean Energy
          </div>
          <p className="text-xs text-stone-400">
            One generation. One environment. One sustainable future.
          </p>
        </div>

        <div className="text-xs text-stone-400 space-y-1 sm:text-right">
          <div className="font-mono text-emerald-300">
            #CleanEnergyKenya · #RenewableEnergy · #GoGreen · #ClimateAction
          </div>
          <div className="flex flex-wrap sm:justify-end gap-4 pt-1">
            <a href="#messages" className="hover:text-white transition-colors">
              Key Messages
            </a>
            <a href="#actions" className="hover:text-white transition-colors">
              Practical Actions
            </a>
            <a href="#share" className="hover:text-white transition-colors">
              Social Post
            </a>
            <a href="#pledge" className="hover:text-white transition-colors">
              Youth Pledge
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
};
