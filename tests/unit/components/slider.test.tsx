// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import { Slider } from '@/components/ui/slider'

afterEach(cleanup)

it('fills the track up to its value', () => {
  const props = { 'aria-label': 'Dim', min: 10, max: 30, onChange: () => undefined }
  const { rerender } = render(<Slider {...props} value={15} />)
  const slider = screen.getByRole<HTMLInputElement>('slider', { name: 'Dim' })
  expect(slider.value).toBe('15')
  expect(slider.style.getPropertyValue('--filled')).toBe('0.25')
  rerender(<Slider {...props} value={99} />)
  expect(slider.style.getPropertyValue('--filled')).toBe('1')
})
