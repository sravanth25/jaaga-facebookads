import React, { useEffect, useState } from 'react';
import { CompetitorAd } from './shared';

/** An ad's image. Meta's image links expire after some days, so it falls back to the hook text. */
export const Creative: React.FC<{ ad: CompetitorAd; className?: string; compact?: boolean }> = ({ ad, className = '', compact }) => {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [ad.data.image]);

  if (ad.data.image && !broken) {
    return (
      <img
        src={ad.data.image}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={`object-cover ${className}`}
      />
    );
  }
  return (
    <div className={`flex items-center justify-center overflow-hidden bg-slate-800 text-slate-200 text-center font-semibold leading-tight ${compact ? 'text-[5px] p-0.5' : 'text-sm p-4'} ${className}`}>
      <span className="line-clamp-5">{ad.analysis?.hook || ad.data.title || ad.data.body || ad.data.format}</span>
    </div>
  );
};
