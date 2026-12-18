import React from 'react'
export function Separator({ orientation = 'horizontal', ...props }) {
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      data-slot="separator"
      {...props}
    />
  )
}
