import React from 'react';

interface IconProps {
  className?: string;
}

export const IconChartBar: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M3 3v18h18" />
    <rect x="7" y="10" width="3" height="7" rx="0.5" />
    <rect x="12.5" y="6" width="3" height="11" rx="0.5" />
    <rect x="18" y="13" width="2.5" height="4" rx="0.5" />
  </svg>
);

export const IconDomeBuilding: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M3 21h18" />
    <path d="M5 21V11h14v10" />
    <path d="M7 11c0-3.2 2.2-5.5 5-6.5 2.8 1 5 3.3 5 6.5" />
    <path d="M12 2.5v2" />
    <path d="M10 21v-5a2 2 0 0 1 4 0v5" />
  </svg>
);

export const IconStorefront: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M3 9l1.5-5h15L21 9" />
    <path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
    <path d="M5 11v9h14v-9" />
    <path d="M9 20v-5h6v5" />
  </svg>
);

export const IconCoins: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <ellipse cx="9" cy="7" rx="5" ry="2.5" />
    <path d="M4 7v5c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5V7" />
    <path d="M4 12v5c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-5" />
    <ellipse cx="16.5" cy="11" rx="4" ry="2" />
    <path d="M12.5 11v7c0 1.1 1.8 2 4 2s4-.9 4-2v-7" />
  </svg>
);

export const IconScale: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M12 3v18" />
    <path d="M7 21h10" />
    <path d="M4 7h16" />
    <path d="M4 7l-2 6h4l-2-6z" />
    <path d="M20 7l-2 6h4l-2-6z" />
  </svg>
);

export const IconShieldCheck: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z" />
    <path d="M9 12l2 2 4-4" />
  </svg>
);

export const IconBook: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5z" />
    <path d="M6 17h13" />
    <path d="M9 7h6" />
  </svg>
);

export const IconGear: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M9.5 2.8h5l.7 2.3a7.6 7.6 0 0 1 1.7 1l2.3-.8 2.5 4.3-1.7 1.8v2l1.7 1.8-2.5 4.3-2.3-.8a7.6 7.6 0 0 1-1.7 1l-.7 2.3h-5l-.7-2.3a7.6 7.6 0 0 1-1.7-1l-2.3.8-2.5-4.3L4 13.4v-2L2.3 9.6l2.5-4.3 2.3.8a7.6 7.6 0 0 1 1.7-1l.7-2.3Z" />
    <circle cx="12" cy="12.4" r="3.1" />
  </svg>
);

export const IconSun: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);

export const IconMoon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />
  </svg>
);

export const IconAwardSeal: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <polygon points="12 2 14.9 5.5 19.3 5.2 20 9.6 22.8 13 20 16.4 19.3 20.8 14.9 20.5 12 24 9.1 20.5 4.7 20.8 4 16.4 1.2 13 4 9.6 4.7 5.2 9.1 5.5" transform="scale(0.85) translate(2,1)" />
    <path d="M9.5 12.5l1.8 1.8 3.5-3.8" />
  </svg>
);

export const IconSpeaker: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M11 5L6 9H3v6h3l5 4V5z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M18.5 5.5a9 9 0 0 1 0 13" />
  </svg>
);

export const IconSpeakerOff: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M11 5L6 9H3v6h3l5 4V5z" />
    <path d="M21 9l-6 6M15 9l6 6" />
  </svg>
);
