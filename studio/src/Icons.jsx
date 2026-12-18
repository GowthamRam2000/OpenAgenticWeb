import { icons } from './generated/icons.js'
import React from 'react'

const shapes = {
  read: (
    <>
      <path d="M2 12c5-10 15-10 20 0-5 10-15 10-20 0Z" />
      <circle cx="12" cy="12" r="3" fill="currentColor" fillOpacity=".15" />
    </>
  ),
  draft: (
    <>
      <path d="M5 20h15M4 16l1-4L15.5 1.5a1.5 1.5 0 0 1 2 0l2 2a1.5 1.5 0 0 1 0 2L9 16l-5 1Zm9-12 5 5" />
    </>
  ),
  manual: (
    <path d="M5.8 13.4V6.6a1.7 1.7 0 0 1 3.4 0V11 4a1.7 1.7 0 0 1 3.4 0v7-5a1.7 1.7 0 0 1 3.4 0v6-3a1.7 1.7 0 0 1 3.4 0v6a7 7 0 0 1-7 7c-3 0-4.7-1-6.6-3.6L2.6 14a1.7 1.7 0 0 1 2.6-2l2.8 3" />
  ),
  application: (
    <>
      <rect
        x="2"
        y="3.5"
        width="20"
        height="17"
        rx="3"
        fill="currentColor"
        fillOpacity=".12"
      />
      <path d="M2.5 9h19M6 6.3h.2M9 6.3h.2M9 9v11M13 13h5m-5 3.5h3" />
    </>
  ),
  archive: (
    <>
      <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" />
      <rect
        x="2"
        y="3"
        width="20"
        height="5"
        rx="1.5"
        fill="currentColor"
        fillOpacity=".08"
      />
      <path d="M9 12h6" />
    </>
  ),
}
export function Glyph({ name, size = 18, ...props }) {
  const icon = icons[name]
  return (
    <svg
      {...props}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      stroke="currentColor"
      fill="none"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={props['aria-label'] ? undefined : true}
      role={props['aria-label'] ? 'img' : undefined}
    >
      {icon ? (
        <>
          <path
            d={icon.facet}
            stroke="none"
            fill="currentColor"
            fillOpacity="0.16"
          />
          <path d={icon.edges} />
        </>
      ) : (
        shapes[name]
      )}
    </svg>
  )
}
export const accessLabels = {
  read: 'Reading',
  draft: 'Form filling',
  manual: 'People only',
}
