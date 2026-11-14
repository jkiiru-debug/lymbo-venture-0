import React, { useState, useMemo } from 'react';
import { Download, CheckCircle2 } from 'lucide-react';
import { KENYA_COUNTIES_DATA } from '../../data/kenyaCountiesAndSubCounties';
import {
  CAMPAIGN_CONCLUSION,
  PRACTICAL_ACTIONS,
  PracticalAction,
  YouthPledgeRecord,
  downloadPledgeCertificatePdf
} from '../../data/cleanEnergyCampaign';

interface YouthPledgeSectionProps {
  selectedActions: PracticalAction['id'][];
  onToggleAction: (id: PracticalAction['id']) => void;
  pledges: YouthPledgeRecord[];
  onAddPledge: (pledge: YouthPledgeRecord) => void;
}

export const YouthPledgeSection: React.FC<YouthPledgeSectionProps> = ({
  selectedActions,
  onToggleAction,
  pledges,
  onAddPledge
}) => {
  const [fullName, setFullName] = useState('');
  const [county, setCounty] = useState('Nairobi');
  const [subCounty, setSubCounty] = useState('Westlands');
  const [groupOrSchool, setGroupOrSchool] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedPledge, setSubmittedPledge] = useState<YouthPledgeRecord | null>(null);

  const availableSubCounties = useMemo(() => {
    const found = KENYA_COUNTIES_DATA.find(c => c.name === county);
    return found ? found.constituencies : [];
  }, [county]);

  const handleCountyChange = (nextCounty: string) => {
    setCounty(nextCounty);
    const found = KENYA_COUNTIES_DATA.find(c => c.name === nextCounty);
    setSubCounty(found?.constituencies[0] || '');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanName = fullName.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Please enter your full name (at least 2 characters).');
      return;
    }

    if (selectedActions.length === 0) {
      setErrorMsg('Please select at least one practical action to include in your pledge.');
      return;
    }

    const record: YouthPledgeRecord = {
      id: `pledge-${Date.now()}`,
      name: cleanName,
      county,
      subCounty: subCounty || county,
      groupOrSchool: groupOrSchool.trim() || 'Independent Youth Champion',
      actions: [...selectedActions],
      createdAt: new Date().toISOString().split('T')[0]
    };

    onAddPledge(record);
    setSubmittedPledge(record);
    setFullName('');
    setGroupOrSchool('');
  };

  return (
    <section id="pledge" className="py-16 sm:py-20 bg-white">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        {/* Editorial Conclusion Banner separated cleanly by hairline borders */}
        <div className="max-w-3xl mx-auto text-center py-8 mb-14 border-y border-stone-200">
          <p className="text-xs font-medium uppercase tracking-wide text-[#0D4A2E] mb-3">
            Campaign Conclusion
          </p>
          <blockquote
            className="font-display text-xl sm:text-2xl font-semibold text-[#141A16] leading-relaxed"
            style={{ textWrap: 'balance' }}
          >
            &ldquo;{CAMPAIGN_CONCLUSION}&rdquo;
          </blockquote>
        </div>

        {/* Interactive Youth Action Pledge & Community Wall */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          <div className="lg:col-span-6 bg-[#F8FAF7] border border-stone-200 rounded-xl p-6 sm:p-8">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#141A16] mb-2">
              Make Your Clean Energy Pledge
            </h2>
            <p className="text-sm text-stone-600 leading-relaxed mb-6">
              Commit to practical clean energy and conservation actions in your county, school club, or community group and download your personalized pledge certificate.
            </p>

            {submittedPledge && (
              <div
                role="status"
                className="mb-6 bg-white border border-[#0D4A2E]/30 rounded-lg p-5 space-y-3"
              >
                <div className="flex items-start gap-2.5 text-[#0D4A2E]">
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <div className="text-sm font-bold">
                      Pledge Recorded for {submittedPledge.name}
                    </div>
                    <div className="text-xs text-stone-600 mt-0.5">
                      {submittedPledge.subCounty}, {submittedPledge.county} County
                      <span className="mx-1.5 text-stone-300" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {submittedPledge.actions.length} action(s)
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => downloadPledgeCertificatePdf(submittedPledge)}
                  className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#0D4A2E] hover:bg-[#093621] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Download Pledge Certificate (PDF)</span>
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="pledgeFullName"
                  className="block text-xs font-semibold text-stone-700 mb-1.5"
                >
                  Full Name *
                </label>
                <input
                  id="pledgeFullName"
                  type="text"
                  required
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  placeholder="e.g. Amina Mohamed"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg text-[#141A16] focus:outline-none focus:border-[#0D4A2E]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="pledgeCounty"
                    className="block text-xs font-semibold text-stone-700 mb-1.5"
                  >
                    County *
                  </label>
                  <select
                    id="pledgeCounty"
                    value={county}
                    onChange={e => handleCountyChange(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg text-[#141A16] focus:outline-none focus:border-[#0D4A2E]"
                  >
                    {KENYA_COUNTIES_DATA.map(c => (
                      <option key={c.code} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="pledgeSubCounty"
                    className="block text-xs font-semibold text-stone-700 mb-1.5"
                  >
                    Constituency / Sub-County
                  </label>
                  <select
                    id="pledgeSubCounty"
                    value={subCounty}
                    onChange={e => setSubCounty(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg text-[#141A16] focus:outline-none focus:border-[#0D4A2E]"
                  >
                    {availableSubCounties.map(sc => (
                      <option key={sc} value={sc}>
                        {sc}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="pledgeGroup"
                  className="block text-xs font-semibold text-stone-700 mb-1.5"
                >
                  School, Environmental Club or Youth Group
                </label>
                <input
                  id="pledgeGroup"
                  type="text"
                  value={groupOrSchool}
                  onChange={e => setGroupOrSchool(e.target.value)}
                  placeholder="e.g. Kisumu Eco-Youth Network"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg text-[#141A16] focus:outline-none focus:border-[#0D4A2E]"
                />
              </div>

              <fieldset className="pt-2">
                <legend className="text-xs font-semibold text-stone-700 mb-2">
                  Actions Committed To *
                </legend>
                <div className="space-y-2">
                  {PRACTICAL_ACTIONS.map(action => {
                    const checked = selectedActions.includes(action.id);
                    return (
                      <label
                        key={action.id}
                        className="flex items-start gap-2.5 p-2.5 bg-white border border-stone-200 rounded-lg cursor-pointer hover:border-stone-300"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleAction(action.id)}
                          className="mt-1 w-4 h-4 accent-[#0D4A2E]"
                        />
                        <span className="text-xs sm:text-sm text-stone-800">
                          <span className="font-mono font-semibold text-[#0D4A2E] mr-1.5 tabular-nums">
                            {action.number}.
                          </span>
                          <span className="font-semibold">{action.title}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {errorMsg && (
                <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                className="w-full min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0D4A2E] hover:bg-[#093621] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Submit Youth Pledge
              </button>
            </form>
          </div>

          {/* Right column: Recent Youth Pledges across Kenya */}
          <div className="lg:col-span-6">
            <div className="flex items-baseline justify-between gap-4 pb-4 border-b border-stone-200 mb-5">
              <h3 className="font-display text-lg sm:text-xl font-bold text-[#141A16]">
                Recent Youth Commitments
              </h3>
              <span className="font-mono text-xs text-stone-500 tabular-nums">
                {pledges.length} total pledges
              </span>
            </div>

            <div className="divide-y divide-stone-200 border border-stone-200 rounded-xl bg-white overflow-hidden">
              {pledges.map(item => (
                <div key={item.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm text-[#141A16]">
                      {item.name}
                    </div>
                    <div className="text-xs text-stone-500 mt-0.5">
                      {item.groupOrSchool}
                      <span className="mx-1.5 text-stone-300" aria-hidden="true">·</span>
                      {item.subCounty}, {item.county}
                    </div>
                    <div className="text-xs text-[#0D4A2E] font-medium mt-1.5">
                      {item.actions
                        .map(id => {
                          if (id === 'solar') return 'Solar Energy';
                          if (id === 'conservation') return 'Conservation';
                          return 'Awareness';
                        })
                        .join(' · ')}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-xs text-stone-400 tabular-nums">
                      {item.createdAt}
                    </span>
                    <button
                      type="button"
                      onClick={() => downloadPledgeCertificatePdf(item)}
                      className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-stone-700 hover:text-[#0D4A2E] border border-stone-200 hover:border-[#0D4A2E] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Certificate PDF
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
