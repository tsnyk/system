// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'

vi.setConfig({ testTimeout: 30_000 })
afterEach(cleanup)

const page = (open: boolean) => (
  <>
    <p>Page</p>
    <Sheet open={open}>
      <SheetContent>
        <SheetTitle>Menu</SheetTitle>
        <div data-testid="short" style={{ overflowY: 'auto' }} />
        <div data-testid="long" style={{ overflowY: 'auto' }}>
          <p>Row</p>
        </div>
      </SheetContent>
    </Sheet>
  </>
)

/** Drags from `target`; true if the browser may scroll with it. */
function drag(target: Element, dy = -40, fingers = 1) {
  const send = (type: string, y: number) => {
    const event = new Event(type, { bubbles: true, cancelable: true })
    const touches = Array.from({ length: fingers }, () => ({ clientX: 100, clientY: y }))
    Object.defineProperty(event, 'touches', { value: touches })
    return target.dispatchEvent(event)
  }
  send('touchstart', 300)
  return send('touchmove', 300 + dy)
}

describe('page behind an open sheet', () => {
  it('does not move with a drag that has nothing to scroll', () => {
    render(page(true))
    // Layout does not exist here: this list is longer than its box, the other one fits.
    Object.defineProperty(screen.getByTestId('long'), 'scrollHeight', { value: 500 })

    expect(drag(screen.getByText('Menu'))).toBe(false)
    expect(drag(screen.getByTestId('short'))).toBe(false)
    expect(drag(document.querySelector('[data-slot=sheet-overlay]')!)).toBe(false)
    expect(drag(screen.getByText('Row'))).toBe(true)
  })

  it('can still be zoomed with two fingers', () => {
    render(page(true))
    expect(drag(screen.getByText('Menu'), -40, 2)).toBe(true)
  })

  it('scrolls again once the sheet is closed', () => {
    const { rerender } = render(page(true))
    rerender(page(false))
    expect(drag(screen.getByText('Page'))).toBe(true)
  })
})
