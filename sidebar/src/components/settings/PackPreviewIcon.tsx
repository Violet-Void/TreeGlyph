import React, { useEffect, useState } from 'react'
import { createBundledIconDataReader } from '../../../../src/shared/bundled-icon-data'

const getIconData = createBundledIconDataReader(message => browser.runtime.sendMessage(message))

// Callers key this component by packaged asset. A late reply for an old
// pack or palette cannot replace the current glyph.
export function PackPreviewIcon({
  asset,
  name,
  size,
}: {
  asset: string
  name: string
  size: number
}) {
  const directUrl = browser.runtime.getURL(asset)
  const safari = directUrl.startsWith('safari-web-extension:')
  const [dataUrl, setDataUrl] = useState<string>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!safari) return
    let current = true
    void getIconData(asset).then(result => {
      if (current) {
        setDataUrl(result)
        if (!result) setFailed(true)
      }
    })
    return () => {
      current = false
    }
  }, [asset, safari])

  const src = safari ? dataUrl : directUrl
  if (!src || failed)
    return (
      <span
        role={failed ? 'img' : undefined}
        aria-label={failed ? name + ' icon preview unavailable' : undefined}
        aria-hidden={failed ? undefined : true}
        title={name}
        style={{ width: size, height: size }}
        className="settings-preview-placeholder"
      />
    )
  return (
    <img
      src={src}
      width={size}
      height={size}
      alt={name + ' icon'}
      title={name}
      onError={() => setFailed(true)}
    />
  )
}
