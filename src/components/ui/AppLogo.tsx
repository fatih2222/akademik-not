import { useId } from 'react'

/**
 * The app mark: an ink-indigo tile with a white "A" whose crossbar is an amber highlighter stroke.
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
      <g transform="translate(32 32) scale(0.96) translate(-32 -32)">
        <rect x="15" y="35" width="34" height="8" rx="2.5" fill="#ffc53d" transform="rotate(-5 32 39)" />
        <path d="M18.5 50 L32 14.5 L45.5 50" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  )
}
