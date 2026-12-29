// The extension owns the IMG slots under its sidebar root. Everywhere else
// in GitHub's repository explorer, painting must retain the host's SVG.
export function nativeIcon(selector: string) {
  return `${selector}:not(#treeglyph-root *)`;
}
