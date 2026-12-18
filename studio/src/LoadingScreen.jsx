import React from 'react'
import { cn } from './lib/utils'
import { Spinner } from './components/ui/spinner'
import { Empty, EmptyTitle, EmptyDescription } from './components/ui/empty'
import './loading.css'
export function LoadingScreen({
  fullscreen = false,
  title = 'Loading release workspace',
  description,
}) {
  const Container = fullscreen ? 'main' : 'div'
  return (
    <Container className={cn('loading-screen', fullscreen && 'fullscreen')}>
      <Empty role="status" className="loading-content">
        <Spinner />
        {fullscreen ? <h1>{title}</h1> : <EmptyTitle>{title}</EmptyTitle>}
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </Empty>
    </Container>
  )
}
