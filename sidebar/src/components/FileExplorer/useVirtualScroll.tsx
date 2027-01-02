import React, { useCallback, useMemo, useRef, useState } from 'react'
import { useCallbackRef } from './useLatestValueRef'

function memoize<Args extends AnyArray, R>(
  fn: (...args: Args) => R,
  serializeArguments: (...args: Args) => string | number,
): (...args: Args) => R {
  const memory = new Map<string | number, R>()
  return (...args) => {
    const key = serializeArguments(...args)
    let r = memory.get(key)
    if (!r) memory.set(key, (r = fn(...args)))
    return r
  }
}

export type AlignMode = 'top' | 'end' | 'lazy'

export function useVirtualScroll<E extends HTMLElement>({
  totalAmount,
  viewportHeight,
  rowHeight,
  overScan = 0,
}: {
  totalAmount: number
  overScan?: number
  viewportHeight: number
  rowHeight: number
}) {
  const totalHeight = totalAmount * rowHeight

  const ref = useRef<E | null>(null) // TODO: compare DOM native event listener
  const [scrollTop, setScrollTop] = useState(0)

  const onScroll = useCallback((e: React.UIEvent<E, UIEvent>) => {
    setScrollTop(e.currentTarget.scrollTop)
  }, [])

  const [startRenderIndex, endRenderIndex] = useMemo(() => {
    const viewportLastItemOverflow = viewportHeight % rowHeight
    const visibleRowCount = (viewportHeight - viewportLastItemOverflow) / rowHeight
    const inViewIndexFirst = (Math.min(scrollTop, totalHeight - viewportHeight) / rowHeight) >> 0
    const inViewIndexLast = inViewIndexFirst + visibleRowCount
    const renderIndexFirst = Math.max(0, inViewIndexFirst - overScan)
    const renderIndexLast = Math.min(totalAmount, inViewIndexLast + overScan)
    return [renderIndexFirst, renderIndexLast]
  }, [scrollTop, viewportHeight, overScan, rowHeight, totalAmount, totalHeight])

  const indexes = useMemo(() => {
    const indexes: number[] = []
    let i = startRenderIndex
    while (i < endRenderIndex) indexes.push(i++)
    return indexes
  }, [startRenderIndex, endRenderIndex])

  const mapStyles = useCallback(
    (row: number): React.CSSProperties => ({
      position: 'absolute',
      top: 0,
      transform: `translateY(${row * rowHeight}px)`,
      width: '100%',
      height: rowHeight,
    }),
    [rowHeight],
  )
  const memoizedStyler = useMemo(() => memoize(mapStyles, row => row), [mapStyles])

  const visibleRows: { row: number; style: React.CSSProperties }[] = useMemo(
    () =>
      indexes.map(row => ({
        row,
        style: memoizedStyler(row),
      })),
    [indexes, memoizedStyler],
  )

  const containerStyle: React.CSSProperties = useMemo(
    () => ({
      height: totalHeight,
      position: 'relative',
    }),
    [totalHeight],
  )

  const scrollToItem = useCallbackRef((row: number, mode: AlignMode) => {
    const getOffsetEnd = (height = viewportHeight) => row * rowHeight + rowHeight - height
    const getOffsetTop = () => row * rowHeight

    const updateScrollPosition = (scrollTop: number) => {
      // The browser may clamp a requested offset while the pane is hidden,
      // still being measured, or shorter than its content. Store what it
      // actually accepted, not an offset that may never emit a scroll event.
      const element = ref.current
      if (element) {
        element.scrollTop = scrollTop
        setScrollTop(element.scrollTop)
      } else {
        setScrollTop(scrollTop)
      }
    }

    switch (mode) {
      case 'top':
        return updateScrollPosition(getOffsetTop())
      case 'end':
        return updateScrollPosition(getOffsetEnd())
      case 'lazy': {
        // Focus happens during mousedown, before click. A stale requested
        // offset must not move an already visible row out from under the pointer.
        const actualTop = ref.current?.scrollTop ?? scrollTop
        const actualHeight = ref.current?.clientHeight ?? viewportHeight
        // A zero-height overflow container can still scroll, but no row is
        // visible yet. Do not align a row against a nonexistent viewport.
        if (actualHeight <= 0) {
          setScrollTop(actualTop)
          return
        }
        const isAbove = row * rowHeight < actualTop
        const isBelow = row * rowHeight + rowHeight > actualTop + actualHeight
        if (isBelow) {
          updateScrollPosition(getOffsetEnd(actualHeight))
        } else if (isAbove) {
          updateScrollPosition(getOffsetTop())
        } else {
          setScrollTop(actualTop)
        }
      }
    }
  })

  return {
    ref,
    visibleRows,
    onScroll,
    containerStyle,
    scrollToItem,
  }
}
