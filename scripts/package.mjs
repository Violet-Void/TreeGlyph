import {spawnSync} from "node:child_process"
import fs from "node:fs/promises"
import {fileURLToPath} from "node:url"
import path from "node:path"
const root = fileURLToPath(new URL("../", import.meta.url))
const archives = path.join(root, "out")
await fs.mkdir(archives, {recursive: true})
for (const target of ["chrome-edge", "firefox", "safari"]) {
  const cwd = path.join(root, "dist", target)
  const manifest = JSON.parse(
    await fs.readFile(path.join(cwd, "manifest.json"), "utf8"),
  )
  if (manifest.name !== "TreeGlyph")
    throw Error("Build TreeGlyph before packaging.")
  const temp = await fs.mkdtemp(path.join(archives, ".package-"))
  try {
    const archive = path.join(temp, "extension.zip")
    const result = spawnSync("zip", ["-qr", archive, "."], {
      cwd,
      stdio: "inherit",
    })
    if (result.status !== 0) throw result.error || Error("zip failed")
    await fs.rename(
      archive,
      path.join(
        archives,
        "TreeGlyph-" + target + "-" + manifest.version + ".zip",
      ),
    )
  } finally {
    await fs.rm(temp, {recursive: true, force: true})
  }
}
