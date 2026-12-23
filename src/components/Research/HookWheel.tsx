import React, { useMemo, useState } from 'react';
import { AdGroup, CompetitorAd } from './shared';
import { Creative } from './Creative';

const SIZE = 460;
const TILE_W = 34;
const TILE_H = 44;

/** Fill rings from the centre out; each ring holds as many tiles as its circumference allows. */
function ringPositions(count: number) {
  const rings: { radius: number; size: number }[] = [];
  let left = count;
  for (let radius = 86; left > 0; radius += TILE_H + 2) {
    const size = Math.min(left, Math.floor((2 * Math.PI * radius) / (TILE_W + 3)));
    rings.push({ radius, size });
    left -= size;
  }
  return rings.flatMap(({ radius, size }, ring) =>
    Array.from({ length: size }, (_, i) => ({ radius, angle: (i / size) * 360 + ring * 9 })),
  );
}

interface Props {
  groups: AdGroup[];
  pending: CompetitorAd[];
  avgScore: number | null;
  highlight: string | null;
  onOpen: (ad: CompetitorAd) => void;
}

export const HookWheel: React.FC<Props> = ({ groups, pending, avgScore, highlight, onOpen }) => {
  const [hovered, setHovered] = useState<CompetitorAd | null>(null);
  const tiles = useMemo(
    () => [
      ...groups.flatMap((g) => g.ads.map((ad) => ({ ad, color: g.color, group: g.name }))),
      ...pending.map((ad) => ({ ad, color: '#334155', group: '' })),
    ],
    [groups, pending],
  );
  const positions = useMemo(() => ringPositions(tiles.length), [tiles.length]);
  const outer = positions.length ? positions[positions.length - 1].radius + TILE_H / 2 + 8 : 120;
  const scale = SIZE / 2 / Math.max(outer, 150);
  const pct = (v: number) => `${(v / SIZE) * 100}%`;

  return (
    <div>
      <div className="relative w-full max-w-[460px] aspect-square mx-auto" onMouseLeave={() => setHovered(null)}>
        {tiles.map(({ ad, color, group }, i) => {
          const { radius, angle } = positions[i];
          const rad = ((angle - 90) * Math.PI) / 180;
          const dim = highlight !== null && group !== highlight;
          return (
            <button
              key={ad.ad_id}
              onClick={() => onOpen(ad)}
              onMouseEnter={() => setHovered(ad)}
              onFocus={() => setHovered(ad)}
              aria-label={`Open ad: ${ad.analysis?.hook || ad.data.title || ad.ad_id}`}
              className="absolute rounded-md overflow-hidden border-2 transition-all duration-500 hover:z-10 focus-visible:z-10 hover:brightness-125 focus-visible:outline-2 focus-visible:outline-white"
              style={{
                width: pct(TILE_W * scale),
                height: pct(TILE_H * scale),
                left: pct(SIZE / 2 + Math.cos(rad) * radius * scale),
                top: pct(SIZE / 2 + Math.sin(rad) * radius * scale),
                transform: `translate(-50%, -50%) rotate(${angle}deg)`,
                borderColor: color,
                opacity: dim ? 0.15 : ad.analysis ? 1 : 0.45,
              }}
            >
              <Creative ad={ad} compact className="w-full h-full" />
            </button>
          );
        })}
        <div className="absolute inset-0 m-auto h-[22%] w-[22%] rounded-full border-[3px] border-blue-500 bg-slate-950 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-2xl sm:text-3xl font-black text-blue-400 tabular-nums">{avgScore?.toFixed(1) ?? '–'}</span>
          <span className="text-[9px] text-slate-400">avg hook score</span>
        </div>
      </div>
      <p className="mt-3 h-8 text-center text-[11px] text-slate-400 line-clamp-2">
        {hovered?.analysis ? `${hovered.analysis.score}/10 · “${hovered.analysis.hook}”` : 'Each tile is an ad. Click one for its teardown.'}
      </p>
    </div>
  );
};
