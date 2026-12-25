import React from 'react';

interface HeroArtworkProps {
  variant?: 'card' | 'login-bg';
}

/**
 * Clean, text-free cooperative banking illustration (lush green hills, digital banking phone
 * with verified shield, cooperative smart card, stacked gold coins, and growing sprout).
 * Never collides with dynamic Branding text overlays.
 */
export const HeroArtwork: React.FC<HeroArtworkProps> = ({ variant = 'login-bg' }) => {
  const isCard = variant === 'card';

  return (
    <div
      className={`w-full h-full relative overflow-hidden select-none pointer-events-none ${
        isCard
          ? 'bg-gradient-to-br from-[#0E7469] via-[#076646] to-[#043C29]'
          : 'bg-gradient-to-br from-[#0A5E56] via-[#076B45] to-[#033A26]'
      }`}
    >
      {/* Ambient Sun & Sky Glow */}
      <div className="absolute -top-16 -right-12 w-64 h-64 rounded-full bg-emerald-300/20 blur-3xl" />
      <div className="absolute top-1/3 -left-16 w-56 h-56 rounded-full bg-teal-300/15 blur-3xl" />
      <div className="absolute -bottom-16 right-8 w-72 h-72 rounded-full bg-amber-300/10 blur-3xl" />

      {/* Crisp Text-Free Vector Scene */}
      <svg
        viewBox="0 0 600 520"
        preserveAspectRatio="xMidYMax slice"
        className="w-full h-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="bblHillBack" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#148F68" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#064E3B" stopOpacity="0.85" />
          </linearGradient>
          <linearGradient id="bblHillFront" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#022C22" stopOpacity="0.92" />
          </linearGradient>
          <linearGradient id="bblPhoneGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1D4ED8" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id="bblCardGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0EA5E9" />
            <stop offset="100%" stopColor="#0369A1" />
          </linearGradient>
          <linearGradient id="bblGoldGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FDE047" />
            <stop offset="60%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
        </defs>

        {/* Subtle Grid Dots */}
        <g opacity="0.12" fill="#A7F3D0">
          <circle cx="80" cy="70" r="2.5" />
          <circle cx="115" cy="70" r="2.5" />
          <circle cx="150" cy="70" r="2.5" />
          <circle cx="480" cy="90" r="2.5" />
          <circle cx="515" cy="90" r="2.5" />
          <circle cx="515" cy="125" r="2.5" />
        </g>

        {/* Rolling Cooperative Green Hills */}
        <path
          d="M0,330 Q140,260 290,315 T600,295 L600,520 L0,520 Z"
          fill="url(#bblHillBack)"
        />
        <path
          d="M0,385 Q180,335 350,385 T600,360 L600,520 L0,520 Z"
          fill="url(#bblHillFront)"
        />

        {/* Digital Banking Illustration Cluster (Bottom-Right Balanced) */}
        <g transform={isCard ? 'translate(105, 85) scale(0.92)' : 'translate(185, 195) scale(0.76)'}>
          {/* Growing Sprout Behind Coins */}
          <path
            d="M320,255 C320,190 325,140 340,95"
            stroke="#4ADE80"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M332,145 C295,125 275,90 305,72 C335,88 338,125 332,145 Z"
            fill="#22C55E"
          />
          <path
            d="M335,112 C370,88 408,95 398,126 C378,142 350,132 335,112 Z"
            fill="#4ADE80"
          />
          <path
            d="M324,185 C362,162 396,172 382,202 C360,214 335,204 324,185 Z"
            fill="#16A34A"
          />

          {/* Digital Smartphone with Shield */}
          <rect
            x="45"
            y="88"
            width="138"
            height="228"
            rx="22"
            fill="url(#bblPhoneGrad)"
            stroke="#60A5FA"
            strokeOpacity="0.45"
            strokeWidth="3"
          />
          <rect x="57" y="104" width="114" height="194" rx="14" fill="#0F294A" />
          {/* Verified Shield Emblem on Screen */}
          <path
            d="M114,136 L146,150 V177 C146,198 132,216 114,224 C96,216 82,198 82,177 V150 L114,136 Z"
            fill="#10B981"
            fillOpacity="0.22"
            stroke="#34D399"
            strokeWidth="2.5"
          />
          <path
            d="M101,180 L110,190 L129,169"
            fill="none"
            stroke="#6EE7B7"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Subtle UI Bars on Phone */}
          <rect x="76" y="244" width="76" height="8" rx="4" fill="#38BDF8" fillOpacity="0.45" />
          <rect x="88" y="262" width="52" height="6" rx="3" fill="#94A3B8" fillOpacity="0.35" />

          {/* Tilted Cooperative Smart Card */}
          <g transform="translate(135, 195) rotate(-10)">
            <rect
              x="0"
              y="0"
              width="165"
              height="102"
              rx="14"
              fill="url(#bblCardGrad)"
              stroke="#BAE6FD"
              strokeOpacity="0.45"
              strokeWidth="2"
            />
            <rect x="18" y="26" width="26" height="20" rx="4" fill="#FCD34D" />
            <circle cx="136" cy="28" r="10" fill="#FFFFFF" fillOpacity="0.25" />
            <circle cx="146" cy="28" r="10" fill="#10B981" fillOpacity="0.55" />
            <rect x="18" y="64" width="84" height="7" rx="3.5" fill="#E0F2FE" fillOpacity="0.55" />
            <rect x="18" y="79" width="46" height="5" rx="2.5" fill="#BAE6FD" fillOpacity="0.4" />
          </g>

          {/* Gold Coin Stacks */}
          <g transform="translate(275, 222)">
            {/* Back Tall Stack */}
            <ellipse cx="38" cy="68" rx="28" ry="9" fill="#B45309" />
            <rect x="10" y="20" width="56" height="48" fill="url(#bblGoldGrad)" />
            <ellipse cx="38" cy="56" rx="28" ry="8" fill="#D97706" fillOpacity="0.45" />
            <ellipse cx="38" cy="44" rx="28" ry="8" fill="#D97706" fillOpacity="0.45" />
            <ellipse cx="38" cy="32" rx="28" ry="8" fill="#D97706" fillOpacity="0.45" />
            <ellipse cx="38" cy="20" rx="28" ry="9" fill="#FEF08A" />

            {/* Front Lower Stack */}
            <ellipse cx="85" cy="82" rx="24" ry="8" fill="#92400E" />
            <rect x="61" y="52" width="48" height="30" fill="url(#bblGoldGrad)" />
            <ellipse cx="85" cy="67" rx="24" ry="7" fill="#D97706" fillOpacity="0.45" />
            <ellipse cx="85" cy="52" rx="24" ry="8" fill="#FDE047" />
          </g>
        </g>

        {/* Bottom Dark Emerald Wave Accent */}
        <path
          d="M0,455 Q240,425 600,480 L600,520 L0,520 Z"
          fill="#022C22"
          fillOpacity="0.65"
        />
      </svg>
    </div>
  );
};
