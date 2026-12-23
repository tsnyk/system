"use client"

import * as React from "react"

const OPEN_DIALOG = ":is([role=dialog],[role=alertdialog])[data-open]"

/** Which ways a drag that starts on `target` can scroll something other than the page. */
function scrollersAt(target: Element) {
  const found = { x: false, y: false }
  for (
    let element: Element | null = target;
    element && element !== document.body && element !== document.documentElement;
    element = element.parentElement
  ) {
    const { overflowX, overflowY } = getComputedStyle(element)
    if (element.scrollHeight > element.clientHeight && /auto|scroll/.test(overflowY)) found.y = true
    if (element.scrollWidth > element.clientWidth && /auto|scroll/.test(overflowX)) found.x = true
  }
  return found
}

/** Dragging adjusts a slider or a text selection there, which is not scrolling. */
function dragsSomethingElse(target: Element) {
  if (target instanceof HTMLInputElement && target.type === "range") return true
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)
    return target === document.activeElement && target.selectionStart !== target.selectionEnd
  const selection = getSelection()
  return Boolean(selection && !selection.isCollapsed && selection.containsNode(target, true))
}

/** Zoomed in, or with the keyboard open, dragging the page is how the rest of a dialog is reached. */
function needsPanning() {
  const view = window.visualViewport
  if (!view) return false
  return view.scale > 1.01 || document.documentElement.clientHeight - view.height > 150
}

/**
 * Keeps the page still under a finger while a dialog or sheet is open. Render it in the portal.
 *
 * Base UI only sets `overflow: hidden` on the page, and iOS can still drag the whole page then,
 * fixed elements included. `overscroll-behavior` alone does not help: WebKit ignores it on a list
 * that fits without scrolling (https://bugs.webkit.org/show_bug.cgi?id=243452). So drags that would
 * not scroll anything inside are cancelled. Lists that do scroll need `overscroll-contain`, which
 * keeps a drag past their end from moving the page.
 */
export function TouchScrollLock() {
  React.useEffect(() => {
    let start: { x: number; y: number; scrolls: { x: boolean; y: boolean } } | null = null

    const onStart = (event: TouchEvent) => {
      start = null
      const target = event.target
      // Not during the closing animation: the page may scroll again by then.
      if (event.touches.length > 1 || !(target instanceof Element)) return
      if (!document.querySelector(OPEN_DIALOG) || needsPanning() || dragsSomethingElse(target)) return
      const { clientX, clientY } = event.touches[0]
      start = { x: clientX, y: clientY, scrolls: scrollersAt(target) }
    }

    const onMove = (event: TouchEvent) => {
      // Two fingers zoom.
      if (!start || event.touches.length > 1 || !event.cancelable) return
      // Whatever its direction: iOS drops the whole gesture if its first move is cancelled, and a
      // vertical drag often starts a little sideways.
      if (start.scrolls.y) return
      const { clientX, clientY } = event.touches[0]
      const sideways = Math.abs(clientX - start.x) > Math.abs(clientY - start.y)
      if (start.scrolls.x && sideways) return
      event.preventDefault()
    }

    document.addEventListener("touchstart", onStart, { capture: true, passive: true })
    document.addEventListener("touchmove", onMove, { capture: true, passive: false })
    return () => {
      document.removeEventListener("touchstart", onStart, { capture: true })
      document.removeEventListener("touchmove", onMove, { capture: true })
    }
  }, [])

  return null
}
