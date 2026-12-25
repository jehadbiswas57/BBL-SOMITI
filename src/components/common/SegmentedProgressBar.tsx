import React from 'react';

interface SegmentedProgressBarProps {
  percent: number;
  segments?: number;
  className?: string;
}

export const SegmentedProgressBar: React.FC<SegmentedProgressBarProps> = ({
  percent,
  segments = 3,
  className = '',
}) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const segCount = Math.max(2, Math.min(6, segments));
  const perSeg = 100 / segCount;

  return (
    <div className={`grid gap-1.5 ${className}`} style={{ gridTemplateColumns: `repeat(${segCount}, minmax(0, 1fr))` }}>
      {Array.from({ length: segCount }).map((_, idx) => {
        const segStart = idx * perSeg;
        const fillFraction = Math.max(0, Math.min(1, (clamped - segStart) / perSeg));
        const fillPct = Math.round(fillFraction * 100);
        return (
          <div
            key={idx}
            className="h-3.5 sm:h-4 rounded-lg overflow-hidden bg-[repeating-linear-gradient(-55deg,#e3ece7,#e3ece7_4px,#f3f8f5_4px,#f3f8f5_8px)] border border-[#dce8e1]/70 relative"
          >
            {fillPct > 0 && (
              <div
                className="h-full rounded-lg bg-gradient-to-r from-[#b8e01e] via-[#67d43a] to-[#24c659] transition-all duration-500"
                style={{ width: `${fillPct}%` }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
};
