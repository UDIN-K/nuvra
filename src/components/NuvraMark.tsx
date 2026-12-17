import React from 'react';

interface NuvraMarkProps {
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const SIZE_CLASS: Record<NonNullable<NuvraMarkProps['size']>, string> = {
  xs: 'h-4.5 w-4.5 rounded-[5px]',
  sm: 'h-6 w-6 rounded-[7px]',
  md: 'h-10 w-10 rounded-xl',
};

/**
 * Geometric monogram mark for Nuvra Studio matching /favicon.svg.
 * Pure inline SVG with no decorative status dots.
 */
export const NuvraMark: React.FC<NuvraMarkProps> = ({
  size = 'sm',
  className = '',
}) => {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center bg-zinc-900 text-white shadow-[0_1px_2px_rgba(0,0,0,0.12)] ring-1 ring-inset ring-white/10 dark:bg-zinc-100 dark:text-zinc-950 dark:ring-black/10 ${SIZE_CLASS[size]} ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-[60%] w-[60%]"
        aria-hidden="true"
      >
        <path
          d="M5.5 19V5h2.6l7.8 10.6V5h2.6v14h-2.5L8.1 8.2V19H5.5Z"
          fill="currentColor"
        />
        <path
          d="M15.9 5h2.6v3.2L15.9 5Z"
          className="fill-emerald-400 dark:fill-emerald-600"
        />
      </svg>
    </span>
  );
};
