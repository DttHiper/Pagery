import React from 'react';

interface PageryMarkProps {
  className?: string;
}

export const PageryMark: React.FC<PageryMarkProps> = ({ className = 'h-5 w-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={className}
  >
    <path
      d="M5 3.5C5 2.67157 5.67157 2 6.5 2H14.5L19 6.5V20.5C19 21.3284 18.3284 22 17.5 22H6.5C5.67157 22 5 21.3284 5 20.5V3.5Z"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <path
      d="M14.2 2.2V6.8H18.8L14.2 2.2Z"
      fill="var(--pg-accent)"
    />
    <path
      d="M8.5 11.5H15.5M8.5 15.5H13"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);
