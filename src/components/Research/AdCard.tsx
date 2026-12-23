import React from 'react';
import { Bookmark } from 'lucide-react';
import { CompetitorAd, daysRunning, hookColor, isProven, scoreColor } from './shared';
import { Creative } from './Creative';

export const AdCard: React.FC<{ ad: CompetitorAd; onOpen: () => void }> = ({ ad, onOpen }) => {
  const days = daysRunning(ad);
  return (
    <button
      onClick={onOpen}
      className="text-left flex flex-col rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400 transition-colors"
    >
      <div className="relative w-full aspect-square bg-slate-100 dark:bg-slate-950">
        <Creative ad={ad} className="w-full h-full" />
        {ad.analysis && (
          <span className="absolute top-2 left-2 rounded-md bg-slate-950/90 px-2 py-0.5 text-sm font-black tabular-nums" style={{ color: scoreColor(ad.analysis.score) }}>
            {ad.analysis.score}<span className="text-[10px] text-slate-400">/10</span>
          </span>
        )}
        <span className="absolute top-2 right-2 rounded-md bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">{ad.data.format}</span>
      </div>
      <div className="p-3 flex-1 flex flex-col gap-2 w-full">
        <p className="text-xs font-semibold line-clamp-3 break-words">{ad.analysis ? `“${ad.analysis.hook}”` : 'Not analysed yet'}</p>
        <div className="mt-auto flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5 min-w-0">
            <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ background: hookColor(ad.analysis?.hook_type) }} />
            <span className="truncate">{ad.analysis?.hook_type || '–'}</span>
          </span>
          <span className="flex items-center gap-1 flex-shrink-0">
            {ad.saved && <Bookmark className="h-3 w-3 fill-blue-600 text-blue-600" />}
            <span className={isProven(ad) ? 'font-semibold text-emerald-600 dark:text-emerald-400' : ''}>{days !== null ? `${days}d` : ''}</span>
          </span>
        </div>
      </div>
    </button>
  );
};
