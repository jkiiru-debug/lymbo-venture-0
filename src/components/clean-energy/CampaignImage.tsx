import React, { useState } from 'react';
import { Sun } from 'lucide-react';

interface CampaignImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}

export const CampaignImage: React.FC<CampaignImageProps> = ({
  src,
  alt,
  className = '',
  fallbackTitle
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0D4A2E] via-[#135E3C] to-[#1D3B2B] text-white p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Sun className="w-8 h-8 text-amber-400 mb-3" aria-hidden="true" />
        <p className="text-sm font-medium text-emerald-50 max-w-xs">{fallbackTitle}</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
