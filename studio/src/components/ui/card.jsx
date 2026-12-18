import React from 'react'
import { cn } from '../../lib/utils'
export function Card({ className, ...props }) {
  return (
    <section data-slot="card" className={cn('box', className)} {...props} />
  )
}
export function CardHeader(props) {
  return <div data-slot="card-header" {...props} />
}
export function CardTitle(props) {
  return <h2 data-slot="card-title" {...props} />
}
export function CardContent(props) {
  return <div data-slot="card-content" {...props} />
}
export function CardFooter(props) {
  return <footer data-slot="card-footer" {...props} />
}
