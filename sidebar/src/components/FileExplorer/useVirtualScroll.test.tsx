import { act, renderHook } from '@testing-library/react'
import { useVirtualScroll } from './useVirtualScroll'

function scrollElement() {
  const element = document.createElement('div')
  let height = 0
  let top = 0
  Object.defineProperties(element, {
    clientHeight: { get: () => height },
    scrollTop: {
      get: () => top,
      // jsdom does not lay out or clamp scrolling. Reproduce the browser's
      // initial unmeasured/hidden viewport and subsequent scrollable layout.
      set: (value: number) => {
        top = height ? Math.max(0, Math.min(20 * 37 - height, value)) : 0
      },
    },
  })
  return { element, resize: (next: number) => { height = next } }
}

test('focusing an already visible row does not move it after initial scroll was clamped', () => {
  const view = scrollElement()
  const { result, rerender } = renderHook(
    ({ height }) => useVirtualScroll<HTMLDivElement>({ totalAmount: 20, viewportHeight: height, rowHeight: 37 }),
    { initialProps: { height: 0 } },
  )
  result.current.ref.current = view.element
  act(() => result.current.scrollToItem(3, 'top'))
  expect(view.element.scrollTop).toBe(0)

  // The host pane becomes measurable without an intervening scroll event.
  view.resize(322)
  rerender({ height: 322 })
  act(() => result.current.scrollToItem(2, 'lazy'))
  expect(view.element.scrollTop).toBe(0)
})

test('lazy alignment uses live scroll position and still reveals offscreen rows', () => {
  const view = scrollElement()
  view.resize(322)
  const { result } = renderHook(() => useVirtualScroll<HTMLDivElement>({ totalAmount: 20, viewportHeight: 322, rowHeight: 37 }))
  result.current.ref.current = view.element
  // Native/browser scrolling can occur before React receives onScroll.
  view.element.scrollTop = 148
  act(() => result.current.scrollToItem(5, 'lazy'))
  expect(view.element.scrollTop).toBe(148)
  act(() => result.current.scrollToItem(1, 'lazy'))
  expect(view.element.scrollTop).toBe(37)
  act(() => result.current.scrollToItem(19, 'lazy'))
  expect(view.element.scrollTop).toBe(418)
})

test('lazy alignment does not scroll a zero-height pane before it becomes measurable', () => {
  const element = document.createElement('div')
  // A temporarily zero-height overflow:auto element can still accept scroll
  // offsets in Chromium when its content has height. jsdom models the offset
  // but does not calculate the layout; clientHeight is zero by default.
  const { result } = renderHook(() => useVirtualScroll<HTMLDivElement>({ totalAmount: 20, viewportHeight: 322, rowHeight: 37 }))
  result.current.ref.current = element
  act(() => result.current.scrollToItem(2, 'lazy'))
  expect(element.scrollTop).toBe(0)
})
