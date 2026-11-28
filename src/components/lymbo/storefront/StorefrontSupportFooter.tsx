import React from 'react';
import { MessageCircle, MessageSquare } from 'lucide-react';

interface StorefrontSupportDeskProps {
  supportName: string;
  setSupportName: React.Dispatch<React.SetStateAction<string>>;
  supportSubject: string;
  setSupportSubject: React.Dispatch<React.SetStateAction<string>>;
  supportSubmitted: string | null;
  onSubmit: (e: React.FormEvent) => void;
}

export const StorefrontSupportDesk: React.FC<StorefrontSupportDeskProps> = ({
  supportName,
  setSupportName,
  supportSubject,
  setSupportSubject,
  supportSubmitted,
  onSubmit,
}) => (
  <section
    id="support-desk"
    className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 shadow-xs grid md:grid-cols-12 gap-6 items-center"
  >
    <div className="md:col-span-5 space-y-2">
      <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#145A32] uppercase tracking-wider">
        <MessageSquare className="w-4 h-4" />
        <span>Customer Care Desk</span>
      </div>
      <h2 className="font-display text-2xl font-bold text-stone-900">
        Institutional Tenders, LPOs &amp; Support
      </h2>
      <p className="text-sm text-stone-600 leading-relaxed">
        Need custom LPO monthly allocations for your school or hotel, or have a delivery inquiry? Raise a tracked support ticket directly with our Mombasa team.
      </p>
    </div>
    <form onSubmit={onSubmit} className="md:col-span-7 space-y-3">
      {supportSubmitted && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium rounded-lg">
          {supportSubmitted}
        </div>
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        <input
          type="text"
          required
          value={supportName}
          onChange={(e) => setSupportName(e.target.value)}
          placeholder="Your Name / Organization"
          className="px-3.5 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#145A32]"
        />
        <input
          type="text"
          required
          value={supportSubject}
          onChange={(e) => setSupportSubject(e.target.value)}
          placeholder="How can we help?"
          className="px-3.5 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#145A32]"
        />
      </div>
      <button
        type="submit"
        className="px-5 py-2.5 bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold rounded-lg transition-colors"
      >
        Submit Support Ticket
      </button>
    </form>
  </section>
);

interface StorefrontFooterProps {
  businessHours?: string;
  whatsappSupportFeedbackHref: string;
  onOpenAuth: (mode: 'login' | 'register') => void;
}

export const StorefrontFooter: React.FC<StorefrontFooterProps> = ({
  businessHours,
  whatsappSupportFeedbackHref,
  onOpenAuth,
}) => (
  <footer className="bg-stone-950 text-stone-400 border-t border-stone-800">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-wrap items-center justify-between gap-4 text-xs">
      <div>
        <span className="font-semibold text-white">Lymbo Ventures General Supplies</span> · Mombasa, Kenya ·{' '}
        <span>{businessHours || 'Mon-Sat: 7:00 AM - 6:30 PM'}</span>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <a
          href="#faq"
          className="text-stone-300 hover:text-white underline whitespace-nowrap shrink-0"
        >
          FAQs
        </a>
        <a
          href={whatsappSupportFeedbackHref}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="footer-support-feedback-button"
          className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white border border-emerald-700/70 rounded-lg font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <MessageCircle className="w-3.5 h-3.5 text-[#F5B700] shrink-0" aria-hidden="true" />
          <span>Customer Support/Feedback</span>
        </a>
        <button
          type="button"
          onClick={() => onOpenAuth('login')}
          className="text-stone-300 hover:text-white underline"
        >
          Staff Login
        </button>
        <button
          type="button"
          onClick={() => onOpenAuth('register')}
          className="text-stone-300 hover:text-white underline"
        >
          Join Staff
        </button>
      </div>
    </div>
  </footer>
);
