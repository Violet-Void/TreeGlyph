// Representable fractional widths exercise the boundary without a flaky random retry.
import { getSafeWidth, MINIMAL_CONTENT_VIEWPORT_WIDTH, MINIMAL_WIDTH } from './getSafeWidth'

for (const delta of [0.25, 37.5, 99.75]) {
  it(`[${delta}] should shrink when window is being resized smaller`, () => {
    const randomGrow = delta
    expect(
      getSafeWidth(
        MINIMAL_WIDTH + MINIMAL_CONTENT_VIEWPORT_WIDTH + randomGrow * 2,
        MINIMAL_WIDTH + MINIMAL_CONTENT_VIEWPORT_WIDTH + randomGrow,
      ),
    ).toBe(MINIMAL_WIDTH + randomGrow)
  })

  it(`[${delta}] should not shrink when window is being resized smaller than minimal size`, () => {
    const randomGrow = delta
    expect(getSafeWidth(0, MINIMAL_WIDTH + MINIMAL_CONTENT_VIEWPORT_WIDTH - randomGrow)).toBe(
      MINIMAL_WIDTH,
    )
  })

  it(`[${delta}] should return user-preferred size if not reaching bounds`, () => {
    const randomGrow = delta
    expect(
      getSafeWidth(
        MINIMAL_WIDTH + randomGrow,
        MINIMAL_WIDTH + MINIMAL_CONTENT_VIEWPORT_WIDTH + randomGrow * 2,
      ),
    ).toBe(MINIMAL_WIDTH + randomGrow)
  })
}
