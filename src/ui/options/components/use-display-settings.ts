import { useEffect, useState } from 'react';
import Browser from 'webextension-polyfill';
import { watchDisplaySettings } from '@/shared/display-settings';
import {
  type DisplaySetting,
  hardDefaults,
  type UserConfig,
} from '@/lib/user-config';

type Snapshot = {
  domain: string;
  values: Record<string, unknown> | null;
};

export function useDisplaySettings(domain: string) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    return watchDisplaySettings(Browser.storage, domain, (values) =>
      setSnapshot({ domain, values })
    );
  }, [domain, attempt]);

  const stored = snapshot?.domain === domain ? snapshot.values : undefined;
  const effective = <K extends DisplaySetting>(key: K): UserConfig[K] =>
    (stored?.[`${domain}:${key}`] ??
      stored?.[`default:${key}`] ??
      hardDefaults[key]) as UserConfig[K];

  return {
    loaded: Boolean(stored),
    failed: stored === null,
    retry: () => {
      setSnapshot(undefined);
      setAttempt((n) => n + 1);
    },
    effective,
    hasOverride: (key: DisplaySetting) => stored?.[`${domain}:${key}`] != null,
  };
}
