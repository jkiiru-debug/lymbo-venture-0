import React, { useMemo, useState } from 'react';
import { ChevronDown, HelpCircle, MessageCircle } from 'lucide-react';

interface DeliveryZoneMeta {
  area: string;
  fee: number;
  etaHours: string;
}

interface FaqAccordionSectionProps {
  deliveryAreas: DeliveryZoneMeta[];
  retailPrice: number;
  institutionPrice: number;
  plasticBundlePrice?: number;
  pulpBundlePrice?: number;
  mpesaPaybill: string;
  whatsappNo: string;
  whatsappDisplay: string;
}

type FaqTopic = 'all' | 'delivery' | 'wholesale' | 'mpesa' | 'quality';

interface FaqItem {
  id: string;
  topic: Exclude<FaqTopic, 'all'>;
  topicLabel: string;
  question: string;
  answer: string;
  highlights?: string[];
}

export const FaqAccordionSection: React.FC<FaqAccordionSectionProps> = ({
  deliveryAreas,
  retailPrice,
  institutionPrice,
  plasticBundlePrice = 6000,
  pulpBundlePrice = 3000,
  mpesaPaybill,
  whatsappNo,
  whatsappDisplay,
}) => {
  const [topicFilter, setTopicFilter] = useState<FaqTopic>('all');
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({
    'mombasa-delivery-zones': true,
    'wholesale-moq': false,
    'mpesa-payment-steps': false,
  });

  const faqs: FaqItem[] = useMemo(() => {
    const zoneListSummary =
      deliveryAreas.length > 0
        ? deliveryAreas
            .map((z) => `${z.area} (KES ${z.fee}, ${z.etaHours})`)
            .join(' · ')
        : 'Mombasa Island, Tudor, Nyali, Bamburi, Kisauni, Kiembeni, Changamwe, Likoni, Shimo La Tewa, and Mtwapa';

    return [
      {
        id: 'mombasa-delivery-zones',
        topic: 'delivery',
        topicLabel: 'Mombasa Delivery',
        question: 'Which delivery zones in Mombasa do you cover and what are the dispatch fees?',
        answer:
          'We dispatch daily from our Mombasa Island cold-room across all major coastal zones using cushioned fleet crates. Orders placed before 3:00 PM qualify for same-day delivery within 1 to 4 hours depending on your zone.',
        highlights: [
          `Active Mombasa Zones & Fees: ${zoneListSummary}`,
          'Free delivery note and broken-egg inspection at your gate or kitchen receiving bay.',
        ],
      },
      {
        id: 'wholesale-moq',
        topic: 'wholesale',
        topicLabel: 'Wholesale MOQs',
        question: 'What are the minimum order quantities (MOQs) for wholesale egg trays and carrier supplies?',
        answer: `Household retail orders start from just 1 tray (30 eggs at KES ${retailPrice.toLocaleString()}/tray). Institutional and wholesale pricing (KES ${institutionPrice.toLocaleString()}/tray) applies from 10+ trays or recurring weekly LPO allocations. Bulk 12-tray fleet crates hold 360 eggs per crate.`,
        highlights: [
          `Grade A Retail Eggs: Minimum 1 tray (30 eggs at KES ${retailPrice.toLocaleString()}/tray).`,
          `Wholesale / Institutional Rate: Minimum 10 trays (300 eggs at KES ${institutionPrice.toLocaleString()}/tray) or 1 cushioned 12-tray crate.`,
          `Empty Carrier Trays: Sold wholesale in strapped bundles of 60 trays — Plastic Trays at KES ${Math.round((plasticBundlePrice / 60) * 100) / 100}/tray (KES ${plasticBundlePrice.toLocaleString()}/bundle) and Molded Pulp Trays at KES ${Math.round((pulpBundlePrice / 60) * 100) / 100}/tray (KES ${pulpBundlePrice.toLocaleString()}/bundle).`,
        ],
      },
      {
        id: 'mpesa-payment-steps',
        topic: 'mpesa',
        topicLabel: 'M-Pesa Payments',
        question: 'What M-Pesa payment procedures are accepted for orders and LPO invoices?',
        answer:
          'We accept Lipa na M-Pesa Paybill (details sent upon administrator order approval) as well as Cash on Delivery for household orders and approved 14–30 day LPO bank/M-Pesa settlement for registered Mombasa schools and hotels.',
        highlights: [
          'Step 1: Submit your order — once our administrator approves it, your Paybill Business Number & Account Number are emailed from lymboventures0@gmail.com and unlocked in your Order Tracker.',
          'Step 2: Open M-Pesa → Lipa na M-Pesa → Paybill → Enter the approved Business Number and Account Number.',
          'Step 3: Enter the exact order + delivery total shown in your approval notice and confirm with your PIN.',
        ],
      },
      {
        id: 'egg-shelf-life-candling',
        topic: 'quality',
        topicLabel: 'Quality & Shelf Life',
        question: 'How fresh are the eggs upon delivery and how long do they keep in Mombasa weather?',
        answer:
          'Every tray is candled and shell-checked within 24–48 hours of farm collection before entering our temperature-controlled Mombasa store. Kept in a shaded cool pantry away from direct heat, Grade A eggs stay fresh 21–28 days (and up to 35–40 days refrigerated).',
        highlights: [
          'Any cracked shell discovered during off-loading is replaced immediately by our rider at zero extra cost.',
        ],
      },
      {
        id: 'lpo-and-standing-orders',
        topic: 'wholesale',
        topicLabel: 'Wholesale MOQs',
        question: 'How do Mombasa hotels, bakeries, and boarding schools set up weekly LPO deliveries?',
        answer:
          'Institutions can submit an inquiry through the Support Desk or WhatsApp with your weekly tray volume and preferred morning delivery slot. Our accounts team issues stamped LPO delivery notes and itemized tax invoices for every dispatch.',
      },
    ];
  }, [deliveryAreas, retailPrice, institutionPrice, plasticBundlePrice, pulpBundlePrice, mpesaPaybill]);

  const filteredFaqs = useMemo(() => {
    if (topicFilter === 'all') return faqs;
    return faqs.filter((item) => item.topic === topicFilter);
  }, [faqs, topicFilter]);

  const toggleItem = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const whatsappFaqHref = `https://wa.me/${whatsappNo}?text=${encodeURIComponent(
    'Hello Lymbo Ventures Mombasa, I have a question regarding egg delivery, wholesale MOQs, or M-Pesa payment.'
  )}`;

  return (
    <section
      id="faq"
      aria-label="Frequently Asked Questions"
      data-testid="faq-accordion-section"
      className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-6"
    >
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-stone-100 pb-5">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#145A32] uppercase tracking-wider">
            <HelpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Mombasa Ordering Guide</span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 text-balance">
            Frequently Asked Questions
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            Clear answers on Mombasa County delivery routes, wholesale tray MOQs, and Lipa na M-Pesa Paybill settlement.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Filter FAQ topics"
          className="flex flex-wrap items-center gap-1 p-1 bg-stone-100 rounded-lg self-start lg:self-auto"
        >
          {(
            [
              { id: 'all', label: 'All Topics' },
              { id: 'delivery', label: 'Mombasa Delivery' },
              { id: 'wholesale', label: 'Wholesale MOQs' },
              { id: 'mpesa', label: 'M-Pesa Paybill' },
              { id: 'quality', label: 'Quality & Shelf Life' },
            ] as const
          ).map((tab) => {
            const active = topicFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`faq-topic-${tab.id}`}
                onClick={() => setTopicFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                  active
                    ? 'bg-white text-[#145A32] shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Accordion Items */}
      <div className="divide-y divide-stone-200 border border-stone-200 rounded-xl overflow-hidden">
        {filteredFaqs.map((faq) => {
          const isOpen = Boolean(openIds[faq.id]);
          const panelId = `faq-panel-${faq.id}`;
          return (
            <div key={faq.id} data-testid={`faq-item-${faq.id}`} className="bg-white">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                data-testid={`faq-trigger-${faq.id}`}
                onClick={() => toggleItem(faq.id)}
                className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-[#FAFAF6] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#145A32]"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#145A32]">
                    {faq.topicLabel}
                  </div>
                  <div className="font-display text-sm sm:text-base font-semibold text-stone-900">
                    {faq.question}
                  </div>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-stone-500 shrink-0 transition-transform duration-200 ${
                    isOpen ? 'rotate-180 text-[#145A32]' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {isOpen && (
                <div
                  id={panelId}
                  data-testid={`faq-answer-${faq.id}`}
                  className="px-5 pb-5 pt-1 text-sm text-stone-700 leading-relaxed space-y-2.5 bg-[#FAFAF6]/60 border-t border-stone-100"
                >
                  <p>{faq.answer}</p>
                  {faq.highlights && faq.highlights.length > 0 && (
                    <ul className="space-y-1.5 text-xs text-stone-600 list-disc pl-5">
                      {faq.highlights.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Direct WhatsApp Question Prompt */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-stone-600">
        <span>
          Still unsure about bulk LPO schedules or delivery outside standard Mombasa stages?
        </span>
        <a
          href={whatsappFaqHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 font-semibold text-[#145A32] hover:underline whitespace-nowrap shrink-0"
        >
          <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Ask via WhatsApp ({whatsappDisplay})</span>
        </a>
      </div>
    </section>
  );
};
