import { useEffect, useState } from 'react';
import Browser, { type Storage } from 'webextension-polyfill';
import {
  type DisplaySetting,
  displaySettings,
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
    let active = true;
    const keys = new Set(
      displaySettings.flatMap((field) => [
        `${domain}:${field}`,
        `default:${field}`,
      ])
    );
    // Subscribe before reading so a change during the initial read wins.
    let duringRead: Record<string, unknown> | undefined = {};
    const onChanged = (
      changes: Record<string, Storage.StorageChange>,
      area: string
    ) => {
      if (area !== 'sync') return;
      const patch = Object.fromEntries(
        Object.entries(changes)
          .filter(([key]) => keys.has(key))
          .map(([key, change]) => [key, change.newValue])
      );
      if (!Object.keys(patch).length) return;
      if (duringRead) {
        Object.assign(duringRead, patch);
      } else {
        setSnapshot((previous) =>
          previous?.domain === domain && previous.values
            ? { domain, values: { ...previous.values, ...patch } }
            : previous
        );
      }
    };
    Browser.storage.onChanged.addListener(onChanged);
    Browser.storage.sync.get([...keys]).then(
      (stored) => {
        if (!active) return;
        setSnapshot({ domain, values: { ...stored, ...duringRead } });
        duringRead = undefined;
      },
      () => {
        if (active) setSnapshot({ domain, values: null });
      }
    );
    return () => {
      active = false;
      Browser.storage.onChanged.removeListener(onChanged);
    };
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
