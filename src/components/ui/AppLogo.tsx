import { useId } from 'react'

/**
 * The app mark (Şerh): an ink-indigo tile with a cream fountain-pen nib and an amber ink stroke.
 * Brand colours are fixed on purpose (same as the home-screen icon, scripts/generate-icons.mjs).
 */
export function AppLogo({ size = 28, className }: { size?: number; className?: string }) {
  const id = `logo-${useId().replace(/:/g, '')}`
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3d55e8" />
          <stop offset="1" stopColor="#17217a" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${id})`} />
      <mask id={`${id}-m`}>
        <rect width="64" height="64" fill="#fff" />
        <path d="M32 36.5 V52.5" stroke="#000" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="32" cy="34.5" r="2.3" fill="#000" />
      </mask>
      <g transform="translate(32 32) scale(0.96) translate(-32 -32)">
        <g transform="translate(32 31.25) scale(0.86) translate(-32 -33.75)">
          <path d="M32 53.75 L21 34.5 C20.25 33 20.5 31.25 21.75 30 L29 20.75 V14 H35 V20.75 L42.25 30 C43.5 31.25 43.75 33 43 34.5 Z" fill="#fffbf2" mask={`url(#${id}-m)`} />
          <path d="M22 58.75 C27.75 55.75 36.25 60.75 42 57.25" fill="none" stroke="#ffc53d" strokeWidth="2.8" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  )
}
