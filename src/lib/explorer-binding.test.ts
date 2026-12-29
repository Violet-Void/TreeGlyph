import { describe, expect, it } from 'vitest';
import {
  explorerBindingHash,
  isExplorerBinding,
  readExplorerBinding,
} from './explorer-binding';

describe('exact explorer bindings', () => {
  it('round-trips an unusual basename without treating it as another parameter', () => {
    const target = { kind: 'folder', name: '東京 & notes+100%#1' } as const;
    expect(readExplorerBinding(explorerBindingHash(target))).toEqual(target);
  });
  it.each([
    '',
    '.',
    '..',
    'src/x',
    '*.sh',
    'name\tpart',
    ' name',
    '__proto__',
    '__PROTO__',
    'x'.repeat(256),
  ])('refuses an ambiguous or non-literal name: %j', (name) => {
    expect(isExplorerBinding({ kind: 'file', name })).toBe(false);
  });
  it('does not open a targeted editor for an ordinary options page or unknown kind', () => {
    expect(readExplorerBinding('')).toBeNull();
    expect(readExplorerBinding('#pick=extension&name=ts')).toBeNull();
  });
});
