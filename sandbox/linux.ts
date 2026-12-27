import { execFile, spawnSync } from "node:child_process"
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readlinkSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import path from "node:path"
import { promisify } from "node:util"

const exec = promisify(execFile)
const home = homedir()
const inside = (dir: string, file: string) => file === dir || file.startsWith(dir + "/")

export function project(directory: string) {
  const root = realpathSync(directory)
  if (root === "/" || inside(root, home) || !statSync(root).isDirectory() ||
      /^\/(home|mnt|media|opt|srv|tmp|var|root)$|^\/(usr|bin|boot|dev|etc|proc|run|sys|lib\d*|sbin)(\/|$)/.test(root) ||
      [".config", ".ssh", ".local", ".gnupg", ".aws", ".kube", ".docker"].some(dir => inside(path.join(home, dir), root))) {
    throw new Error("请选择独立项目目录，不能挂载家目录、敏感目录或系统目录")
  }
  return root
}

// Only known runtime layouts. Never expose a whole user bin directory or a package manager's config.
export function runtimes() {
  const found: Record<string, string> = {}
  for (const dir of (process.env.PATH ?? "").split(":")) {
    if (!path.isAbsolute(dir)) continue
    for (const [name, layout] of Object.entries({
      node: /^\.nvm\/versions\/node\/v[\w.-]+\/bin\/node$/,
      python: /^\.pyenv\/versions\/[\w.-]+\/bin\/python[\d.]*$/,
      rustc: /^\.rustup\/toolchains\/[\w.-]+\/bin\/rustc$/,
      bun: /^\.bun\/bin\/bun$/,
    })) {
      const file = path.join(dir, name)
      if (found[name] || !existsSync(file)) continue
      const real = realpathSync(file)
      if (layout.test(path.relative(home, real))) found[name] = name === "bun" ? real : path.dirname(path.dirname(real))
    }
  }
  return found
}

export interface Box {
  root: string
  temp: string
  exchange: string
  tools: Record<string, string>
}

// Only the two public commit fields. Ignore repository config, includes and helpers.
export function gitIdentity() {
  const fields: Record<string, string> = {}
  for (const key of ["name", "email"]) {
    const result = spawnSync("/usr/bin/git", ["config", "--global", "--no-includes", "--get", `user.${key}`], {
      cwd: "/", encoding: "utf8", env: { HOME: home }, timeout: 1500,
    })
    const value = result.stdout?.trim()
    if (result.status === 0 && value && !/[\r\n]/.test(value)) fields[key] = value
  }
  return fields.name && fields.email ? fields : {}
}

export function createBox(directory: string, tools: Record<string, string>, identity: Record<string, string> = {}): Box {
  const root = project(directory)
  const base = "/tmp/opencode"
  mkdirSync(base, { recursive: true, mode: 0o700 })
  const stat = lstatSync(base)
  if (!stat.isDirectory() || stat.uid !== process.getuid?.() || (stat.mode & 0o022) || inside(root, base)) {
    throw new Error("/tmp/opencode 必须属于当前用户且不可由其他用户写入")
  }
  const temp = mkdtempSync(`${base}/aa-private-`)
  try {
    mkdirSync(`${temp}/tmp/opencode`, { recursive: true })
    writeFileSync(`${temp}/passwd`, `sandbox:x:${process.getuid!()}:${process.getgid!()}::/tmp:/bin/sh\n`)
    writeFileSync(`${temp}/group`, `sandbox:x:${process.getgid!()}:\n`)
    if (identity.name && identity.email) {
      writeFileSync(`${temp}/tmp/.gitconfig`, `[user]\nname = ${JSON.stringify(identity.name)}\nemail = ${JSON.stringify(identity.email)}\n`)
    }
    return { root, tools, temp, exchange: mkdtempSync(`${base}/sandbox-`) }
  } catch (error) {
    rmSync(temp, { recursive: true, force: true })
    throw error
  }
}

export function cleanup(box: Box) {
  rmSync(box.temp, { recursive: true, force: true })
}

export async function run(box: Box, argv: string[], cwd = "/workspace", timeout = 120000, signal?: AbortSignal) {
  if (project(box.root) !== box.root) throw new Error("Sandbox project moved")
  const args = ["--die-with-parent", "--new-session", "--unshare-all", "--share-net", "--hostname", "sandbox",
    "--clearenv", "--cap-drop", "ALL", "--dev", "/dev", "--ro-bind", "/usr", "/usr"]
  for (const dir of ["/bin", "/sbin", "/lib", "/lib64"]) {
    if (!existsSync(dir)) continue
    if (lstatSync(dir).isSymbolicLink()) args.push("--symlink", readlinkSync(dir), dir)
    else args.push("--ro-bind", dir, dir)
  }
  for (const file of ["resolv.conf", "hosts", "ssl/certs", "pki/tls/certs", "ld.so.cache", "localtime"]) {
    if (existsSync(`/etc/${file}`)) args.push("--ro-bind", `/etc/${file}`, `/etc/${file}`)
  }
  for (const file of ["passwd", "group"]) args.push("--ro-bind", `${box.temp}/${file}`, `/etc/${file}`)
  const bins = []
  for (const [name, src] of Object.entries(box.tools)) {
    if (realpathSync(src) !== src) throw new Error("Sandbox runtime changed")
    args.push("--ro-bind", src, name === "bun" ? "/tools/bun/bin/bun" : `/tools/${name}`)
    bins.push(`/tools/${name}/bin`)
  }
  const env = { HOME: "/tmp", TMPDIR: "/tmp", USER: "sandbox", LOGNAME: "sandbox", LANG: "C.UTF-8",
    PATH: [...bins, "/usr/local/bin", "/usr/bin", "/bin"].join(":"), GIT_TERMINAL_PROMPT: "0", XDG_CACHE_HOME: "/tmp/cache" }
  for (const [key, value] of Object.entries(env)) args.push("--setenv", key, value)
  // A fresh procfs would still expose host bind source names via mountinfo.
  for (const source of [box.temp, `${box.temp}/tmp`, box.exchange]) {
    if (realpathSync(source) !== source || !lstatSync(source).isDirectory()) throw new Error("Sandbox directory changed")
  }
  args.push("--bind", `${box.temp}/tmp`, "/tmp", "--bind", box.exchange, "/tmp/opencode",
    "--bind", box.root, "/workspace", "--chdir", cwd, "--", ...argv)
  const { stdout, stderr } = await exec("/usr/bin/bwrap", args, {
    env: {}, cwd: "/", signal, timeout, killSignal: "SIGKILL", maxBuffer: 1024 * 1024,
  }).catch((error) => {
    // Do not include execFile's command line (it contains the mount sources).
    throw new Error(`Sandbox ${error.code ?? error.signal ?? "failed"}: ${String(error.stderr || error.stdout || "").slice(-4000).replaceAll(home, "~")}`)
  })
  return stdout + stderr
}

export async function probe(box: Box) {
  const result = await run(box, ["/bin/sh", "-c", 'test "$HOME" = /tmp && test "$PWD" = /workspace && test ! -e /home && test ! -e /proc/self && test -w /tmp/opencode && test ! -w /usr && echo ready'], "/workspace", 5000)
  if (result.trim() !== "ready") throw new Error("Bubblewrap 自检未通过")
}
