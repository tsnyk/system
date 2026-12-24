// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'

import { ColourPicker, hexToHsv, hsvToHex } from '@/components/ui/colour-picker'

vi.setConfig({ testTimeout: 60_000 })
afterEach(() => {
  cleanup()
  Reflect.deleteProperty(window, 'EyeDropper')
})

const onChange = vi.fn()

/** Holds the value like a form does, with a button that changes it from outside. */
function Form({ initial, outside = '#00ff00' }: { initial: string; outside?: string }) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <ColourPicker
        value={value}
        onChange={(hex) => {
          onChange(hex)
          setValue(hex)
        }}
      />
      <button onClick={() => setValue(outside)}>Outside</button>
      <output>{value}</output>
    </>
  )
}

const colour = () => screen.getByRole('status').textContent
const box = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Hex code' })
const area = () => screen.getByRole('slider', { name: 'Saturation and brightness' })
const hue = () => screen.getByRole<HTMLInputElement>('slider', { name: 'Hue' })
const type = (text: string) => fireEvent.change(box(), { target: { value: text } })

it('converts between hex and HSV without losing anything', () => {
  expect(hexToHsv('#ff0000')).toEqual({ h: 0, s: 100, v: 100 })
  expect(hexToHsv('#008080')).toMatchObject({ h: 180, s: 100 })
  for (let n = 0; n < 0xffffff; n += 40_961) {
    const hex = `#${n.toString(16).padStart(6, '0')}`
    expect(hsvToHex(hexToHsv(hex))).toBe(hex)
  }
})

it('follows a typed or pasted hex code as soon as it is valid', () => {
  render(<Form initial="#112233" />)
  type('#3a7')
  expect(colour()).toBe('#33aa77')
  expect(box().value).toBe('#3a7')
  fireEvent.blur(box())
  expect(box().value).toBe('#33aa77')

  type(' AB CD ef ')
  expect(colour()).toBe('#abcdef')
})

it('keeps an invalid code as typed and says so only after leaving the box', () => {
  render(<Form initial="#112233" />)
  type('#12zz')
  expect(colour()).toBe('#112233')
  expect(screen.queryByRole('alert')).toBeNull()

  fireEvent.blur(box())
  expect(box().value).toBe('#12zz')
  expect(box().getAttribute('aria-invalid')).toBe('true')
  expect(screen.getByRole('alert').textContent).toContain('Not a hex code')

  type('#abcdef')
  expect(screen.queryByRole('alert')).toBeNull()
  expect(box().hasAttribute('aria-invalid')).toBe(false)

  type('')
  fireEvent.blur(box())
  expect(box().value).toBe('#abcdef')
})

it('does not submit the form with an invalid code', () => {
  const submit = vi.fn((event: React.FormEvent) => event.preventDefault())
  render(
    <form onSubmit={submit}>
      <Form initial="#112233" />
    </form>,
  )
  type('nope')
  // false: the default action, which submits, was prevented
  expect(fireEvent.keyDown(box(), { key: 'Enter' })).toBe(false)
  expect(screen.getByRole('alert')).toBeTruthy()
  type('#123')
  expect(fireEvent.keyDown(box(), { key: 'Enter' })).toBe(true)
})

it('moves in the area with the keyboard', () => {
  render(<Form initial="#804040" />) // saturation 50%, brightness 50%
  expect(area().getAttribute('aria-valuetext')).toBe('Saturation 50%, brightness 50%')
  fireEvent.keyDown(area(), { key: 'ArrowRight' })
  fireEvent.keyDown(area(), { key: 'ArrowUp', shiftKey: true })
  expect(area().getAttribute('aria-valuetext')).toBe('Saturation 51%, brightness 60%')
  expect(colour()).toBe(hsvToHex({ h: 0, s: 51, v: 60 }))

  fireEvent.keyDown(area(), { key: 'End' })
  fireEvent.keyDown(area(), { key: 'ArrowRight' })
  expect(area().getAttribute('aria-valuenow')).toBe('100')
  // Tab still leaves the area.
  expect(fireEvent.keyDown(area(), { key: 'Tab' })).toBe(true)
})

it('drags in the area, also past its edge, and stops when released', () => {
  render(<Form initial="#0000ff" />)
  vi.spyOn(area(), 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 200, 100))
  let captured = false
  area().setPointerCapture = () => void (captured = true)
  area().hasPointerCapture = () => captured
  const pointer = { pointerId: 1, isPrimary: true, button: 0 }

  fireEvent.pointerMove(area(), { ...pointer, clientX: 110, clientY: 70 })
  expect(colour()).toBe('#0000ff')
  fireEvent.pointerDown(area(), { ...pointer, clientX: 110, clientY: 70 })
  expect(area().getAttribute('aria-valuetext')).toBe('Saturation 50%, brightness 50%')
  fireEvent.pointerMove(area(), { ...pointer, clientX: 500, clientY: -50 })
  expect(colour()).toBe('#0000ff')

  // Down to black and up again: neither the hue nor the place across is lost.
  fireEvent.pointerMove(area(), { ...pointer, clientX: 160, clientY: 120 })
  expect(colour()).toBe('#000000')
  expect(area().getAttribute('aria-valuenow')).toBe('75')
  fireEvent.pointerMove(area(), { ...pointer, clientX: 160, clientY: 20 })
  expect(colour()).toBe('#4040ff')

  captured = false
  fireEvent.pointerMove(area(), { ...pointer, clientX: 10, clientY: 20 })
  expect(colour()).toBe('#4040ff')
})

it('keeps the hue while the colour is grey', () => {
  render(<Form initial="#00ff00" />)
  fireEvent.keyDown(area(), { key: 'Home' })
  expect(colour()).toBe('#ffffff')
  expect(hue().value).toBe('120')

  // A new hue does not show in white, but is there once the colour has saturation again.
  fireEvent.change(hue(), { target: { value: '240' } })
  expect(colour()).toBe('#ffffff')
  type('#808080')
  expect(hue().value).toBe('240')
  fireEvent.keyDown(area(), { key: 'End' })
  expect(colour()).toBe('#000080')
})

it('takes over a change from outside, also over what is being typed', () => {
  render(<Form initial="#ff0000" outside="#008080" />)
  type('nope')
  fireEvent.blur(box())
  onChange.mockClear()
  fireEvent.click(screen.getByRole('button', { name: 'Outside' }))
  expect(box().value).toBe('#008080')
  expect(hue().value).toBe('180')
  expect(screen.queryByRole('alert')).toBeNull()
  expect(onChange).not.toHaveBeenCalled()
})

it('offers the screen picker only where the browser has one', async () => {
  const name = 'Pick a colour from the screen'
  render(<Form initial="#ff0000" />)
  expect(screen.queryByRole('button', { name })).toBeNull()
  cleanup()

  const open = vi.fn(async () => ({ sRGBHex: '#33AA77' }))
  Object.assign(window, { EyeDropper: class { open = open } })
  // The server cannot know, so its HTML never has the button.
  expect(renderToString(<ColourPicker value="#ff0000" onChange={onChange} />)).not.toContain(name)

  render(<Form initial="#ff0000" />)
  fireEvent.click(screen.getByRole('button', { name }))
  await waitFor(() => expect(colour()).toBe('#33aa77'))

  open.mockRejectedValueOnce(new DOMException('cancelled', 'AbortError'))
  fireEvent.click(screen.getByRole('button', { name }))
  await waitFor(() => expect(open).toHaveBeenCalledTimes(2))
  expect(colour()).toBe('#33aa77')
})
