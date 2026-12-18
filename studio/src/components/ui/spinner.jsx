import React from 'react'
import mark from '../../generated/loader.svg?raw'
export function Spinner(props) {
  return (
    <span
      data-slot="spinner"
      aria-hidden="true"
      {...props}
      dangerouslySetInnerHTML={{ __html: mark }}
    />
  )
}
