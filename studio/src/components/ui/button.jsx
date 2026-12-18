import React from 'react'
import { cn } from '../../lib/utils'
export function Button({
  className,
  variant = 'primary',
  type = 'button',
  ...props
}) {
  return (
    <button
      type={type}
      data-slot="button"
      className={cn(variant, className)}
      {...props}
    />
  )
}
