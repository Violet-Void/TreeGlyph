import { forOf } from 'utils/general'
import { dummyPlatformForTypeSafety } from './dummyPlatformForTypeSafety'
import { Gitea } from './Gitea'
import { Gitee } from './Gitee'
import { GitHub } from './GitHub'

const platforms = {
  GitHub,
  Gitee,
  Gitea,
}

function resolvePlatform() {
  return (
    forOf(platforms, (platformName, platform) => {
      const { shouldActivate = () => !!platform.resolvePartialMetaData() } = platform
      if (shouldActivate()) return platform
    }) || dummyPlatformForTypeSafety
  )
}

function getPlatformName() {
  return forOf(platforms, (name, $platform) => {
    if (platform === $platform) return name
  })
}

export const platform = resolvePlatform()
export const platformName = getPlatformName()

export { errors } from './errors'
