import React, { useState } from 'react';

interface CooperativeLogoMarkProps {
  logoUrl?: string | null;
  alt?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Renders the admin-uploaded organization logo preserving aspect ratio.
 * When no logo is uploaded (or fails to load), displays a clean temporary
 * cooperative placeholder mark (three-person green silhouette over a subtle gold arc).
 */
export const CooperativeLogoMark: React.FC<CooperativeLogoMarkProps> = ({
  logoUrl,
  alt = 'BBL SOMITI Logo',
  size = 'lg',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);
  const cleanUrl = (logoUrl || '').trim();
  const hasRealLogo = Boolean(cleanUrl) && !imgError;

  const sizeClass =
    size === 'sm' ? 'h-10 w-auto max-w-[100px]' : size === 'md' ? 'h-12 w-auto max-w-[120px]' : 'h-16 w-auto max-w-[160px]';

  if (hasRealLogo) {
    return (
      <div className={`inline-flex items-center justify-center rounded-2xl bg-white/95 p-1.5 shadow-sm ring-1 ring-emerald-900/10 ${className}`}>
        <img
          src={cleanUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${sizeClass} object-contain rounded-xl`}
        />
      </div>
    );
  }

  // Clean temporary cooperative placeholder matching the reference motif
  const svgDim = size === 'sm' ? 'w-11 h-9' : size === 'md' ? 'w-14 h-11' : 'w-24 h-16';
  return (
    <div className={`inline-flex items-center justify-center ${className}`} aria-label={alt}>
      <svg viewBox="0 0 120 74" fill="none" className={svgDim} role="img" aria-hidden="true">
        <defs>
          <linearGradient id="bblGroupGreen" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1ca039" />
            <stop offset="100%" stopColor="#085b21" />
          </linearGradient>
          <linearGradient id="bblGoldArc" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#0f7c2d" />
            <stop offset="50%" stopColor="#26a944" />
            <stop offset="100%" stopColor="#d9a528" />
          </linearGradient>
        </defs>
        {/* Left member */}
        <circle cx="31" cy="24" r="9.5" fill="url(#bblGroupGreen)" />
        <path
          d="M14 55C14 43.5 21.6 36.5 31 36.5C36.6 36.5 41.5 39 44.6 43.2C41.8 47.4 40.3 52 40.3 56.5H15.5C14.7 56.5 14 55.8 14 55Z"
          fill="url(#bblGroupGreen)"
        />
        {/* Right member */}
        <circle cx="89" cy="24" r="9.5" fill="url(#bblGroupGreen)" />
        <path
          d="M75.4 43.2C78.5 39 83.4 36.5 89 36.5C98.4 36.5 106 43.5 106 55C106 55.8 105.3 56.5 104.5 56.5H79.7C79.7 52 78.2 47.4 75.4 43.2Z"
          fill="url(#bblGroupGreen)"
        />
        {/* Center primary member */}
        <circle cx="60" cy="17.5" r="12" fill="url(#bblGroupGreen)" />
        <path
          d="M38 56C38 41.5 47.8 33 60 33C72.2 33 82 41.5 82 56C82 57 81.2 57.8 80.2 57.8H39.8C38.8 57.8 38 57 38 56Z"
          fill="url(#bblGroupGreen)"
        />
        {/* Flowing green & gold cooperative base curve */}
        <path
          d="M14 66C36 55.5 76 54.5 108 65.5C80 59.5 38 60.5 14 66Z"
          fill="url(#bblGoldArc)"
        />
      </svg>
    </div>
  );
};
