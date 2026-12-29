import assert from "node:assert/strict"
import fs from "node:fs/promises"
import {fileURLToPath} from "node:url"
import path from "node:path"
const root = fileURLToPath(new URL("../", import.meta.url))
const pkg = JSON.parse(
  await fs.readFile(path.join(root, "package.json"), "utf8"),
)
for (const target of ["chrome-edge", "firefox", "safari"]) {
  const dir = path.join(root, "dist", target)
  const files = (await fs.readdir(dir, {recursive: true})).map((file) =>
    file.split(path.sep).join("/"),
  )
  assert.deepEqual(
    files.filter((f) => path.posix.basename(f) === "manifest.json"),
    ["manifest.json"],
  )
  const m = JSON.parse(
    await fs.readFile(path.join(dir, "manifest.json"), "utf8"),
  )
  assert.equal(m.name, "TreeGlyph")
  assert.equal(m.version, pkg.version)
  const notice = await fs.readFile(
    path.join(dir, "licenses/THIRD-PARTY-NOTICES.md"),
    "utf8",
  )
  const themeNotice = notice
    .split(/\r?\n/)
    .find((line) => line.startsWith("- [Material Icon Theme]("))
  assert(
    themeNotice?.includes(
      "npm version `" + pkg.dependencies["material-icon-theme"] + "`",
    ),
    target +
      ": Material Icon Theme notice does not match the pinned dependency",
  )

  assert.equal(m.manifest_version, 3)
  assert(!m.key && !m.update_url && !m.externally_connectable)
  assert(
    m.permissions.includes("storage") && m.permissions.includes("scripting"),
  )
  assert(
    !m.host_permissions.includes("<all_urls>") &&
      !m.host_permissions.includes("*://*/*"),
  )
  const bg = m.background.service_worker
    ? [m.background.service_worker]
    : m.background.scripts
  assert.deepEqual(bg, ["background.js"])
  const entries = m.content_scripts.flatMap((s) => [...s.js, ...(s.css || [])])
  for (const entry of [
    ...entries,
    ...bg,
    m.options_ui.page,
    m.action.default_popup,
    ...Object.values(m.icons),
    ...(m.storage ? [m.storage.managed_schema] : []),
    "sidebar/content.css",
    "injected-sidebar.css",
    "folder-images-open.svg",
    "python.svg",
    "icons/vscode/default_folder.svg",
    "licenses/THIRD-PARTY-NOTICES.md",
    "help.html",
  ]) {
    assert(
      files.includes(entry.replace(/^\.\//, "")),
      target + ": missing " + entry,
    )
  }
  assert(
    entries.some((f) => f.endsWith("main.js")) &&
      entries.includes("sidebar/content.js"),
  )
  assert(
    !files.some((f) =>
      f.split("/").some((s) => s === ".git" || s === "node_modules"),
    ),
  )
  console.log(
    target +
      ": one TreeGlyph manifest, one background, all declared entry points and test assets present.",
  )
}
