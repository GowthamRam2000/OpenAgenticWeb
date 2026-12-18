import React from 'react'
import { cn } from '../../lib/utils'
export function Badge({ className, variant, ...props }) {
  return (
    <span
      data-slot="badge"
      className={cn('pill', variant, className)}
      {...props}
    />
  )
}
