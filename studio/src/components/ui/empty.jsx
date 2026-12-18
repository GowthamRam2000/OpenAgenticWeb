import React from 'react'
export function Empty(props) {
  return <div data-slot="empty" {...props} />
}
export function EmptyTitle(props) {
  return <strong data-slot="empty-title" {...props} />
}
export function EmptyDescription(props) {
  return <span data-slot="empty-description" {...props} />
}
