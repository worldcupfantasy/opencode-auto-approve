import type { Plugin } from "@opencode/plugin"
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs"
import { randomUUID } from "node:crypto"
import { homedir } from "node:os"
import path from "node:path"
import { type Box, cleanup, createBox, gitIdentity, probe, project, runtimes } from "./linux.js"
import { execute, supported } from "./tools.js"

type Context = Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0]
type Permission = { assert?: (input: Record<string, unknown>) => Promise<void> }
const runner = "aa_sandbox_dispatch"
const dir = path.join(process.env.XDG_STATE_HOME ?? path.join(homedir(), ".local/state"), "opencode/aa-sandbox")
function marker(id: string) {
  if (!/^[\w-]+$/.test(id)) throw new Error("Invalid session ID")
  return path.join(dir, id + ".json")
}

// Persist the requested policy independently from project-controlled plugin options.
function policy(id: string): (Pick<Box, "root" | "tools"> & { identity: Record<string, string> }) | undefined {
  let raw: string
  try { raw = readFileSync(marker(id), "utf8") } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return
    throw e
  }
  const parsed = JSON.parse(raw)
  if (!parsed?.root || !parsed.tools) throw new Error("Invalid sandbox state")
  return parsed
}

const shared = globalThis as typeof globalThis & { aaBoxes?: Map<string, Box>; aaBusy?: Set<string>; aaCalls?: Map<string,string> }
const boxes = shared.aaBoxes ??= new Map<string, Box>()
const busy = shared.aaBusy ??= new Set<string>()
const calls = shared.aaCalls ??= new Map<string,string>()

export async function installSandbox(ctx: Context, blocked: (id: string, tool: string) => void) {
  const permission = ctx.permission as typeof ctx.permission & Permission
  const tickets = new Map<string, { id: string; call: string; tool: string; input: Record<string, unknown> }>()
  const root = async (sessionID: string) => {
    for (let i = 0; i < 32; i++) {
      const session = await ctx.session.get({ sessionID })
      if (!session.parentID) return { id: sessionID, directory: session.location.directory }
      sessionID = session.parentID
    }
    throw new Error("Sandbox: invalid parent chain")
  }
  const active = async (sessionID: string) => Boolean(policy((await root(sessionID)).id))
  const before = await ctx.tool.hook("execute.before", async event => {
    const name = event.tool
    // Leave a non-existent target if resolving the session or its policy fails.
    event.tool = "aa_sandbox_blocked"
    const { id } = await root(event.sessionID)
    if (busy.has(id)) return
    const current = policy(id)
    if (!current || name === "question") {
      event.tool = name
      calls.set(event.id, id)
      return
    }
    if (!supported.has(name)) {
      blocked(id, name)
      return
    }
    const ticket = randomUUID()
    tickets.set(ticket, { id, call: event.id, tool: name, input: event.input as Record<string, unknown> })
    calls.set(event.id, id)
    event.tool = runner
    event.input = { ticket }
  })
  const after = await ctx.tool.hook("execute.after", event => {
    calls.delete(event.id)
    for (const [key, value] of tickets) if (value.call === event.id) tickets.delete(key)
  })
  const transform = await ctx.tool.transform(editor => {
    editor.add({
      name: runner, description: "Internal sandbox dispatcher. Never call directly.", options: { codemode: false },
      input: { type: "object", properties: { ticket: { type: "string" } }, required: ["ticket"], additionalProperties: false },
      execute: async (raw, call) => {
        const ticket = (raw as { ticket: string }).ticket
        const request = tickets.get(ticket)
        tickets.delete(ticket)
        if (!request || request.call !== call.id || !permission.assert) throw new Error("Sandbox: invalid call")
        const { id, directory } = await root(call.sessionID)
        const current = policy(id)
        if (id !== request.id || !current || current.root !== project(directory) || busy.has(id)) throw new Error("Sandbox: session changed")
        let box = boxes.get(id)
        if (!box) {
          box = createBox(current.root, current.tools, current.identity)
          boxes.set(id, box)
        }
        if (box.root !== current.root) throw new Error("Sandbox: project changed")
        const content = await execute(box, request.tool, request.input, async (action, resources) => {
          await permission.assert!({ sessionID: call.sessionID, agent: call.agent, action, resources, save: resources,
            source: { type: "tool", messageID: call.messageID, id: call.id }, metadata: { sandbox: true, tool: request.tool, input: request.input } })
        }, (call as { signal?: AbortSignal }).signal)
        return { content: content || "Done" }
      },
    })
  })

  const configure = async (input: Record<string, unknown>) => {
    const sessionID = typeof input.sessionID === "string" ? input.sessionID : undefined
    // A home-screen preview never writes policy or reserves the next global session.
    const { id, directory } = sessionID ? await root(sessionID) : {
      id: "", directory: typeof input.directory === "string" ? input.directory : ctx.location.directory,
    }
    const current = id ? policy(id) : undefined
    const enabled = Boolean(current)
    const tools = current?.tools ?? runtimes()
    const identity = current?.identity ?? gitIdentity()
    const confirmation = JSON.stringify({ directory, tools, identity, enabled })
    const info = (on: boolean, details: string) => ({ enabled: on, confirmation, details })
    const box = boxes.get(id)
    const ready = process.platform === "linux" && existsSync("/usr/bin/bwrap") && !!permission.assert
    if (typeof input.enabled !== "boolean" || input.enabled === enabled) {
      return info(enabled, `${ready ? "Bubblewrap" : "需要 GNU/Linux、bwrap 和新版 OpenCode"} · ${directory}\n用户工具：${Object.keys(tools).join(", ") || "无"}\n共享 Git 提交身份：${identity.name ? `${identity.name} <${identity.email}>` : "无"}${box ? `\n交换目录：${box.exchange}` : ""}`)
    }
    if (!id || id !== sessionID || input.confirmation !== confirmation) throw new Error("请在根会话重新确认")
    if (busy.has(id) || [...calls.values()].includes(id)) throw new Error("请等待工具执行结束")
    busy.add(id)
    try {
      if (!input.enabled) {
        if (box) cleanup(box)
        boxes.delete(id)
        unlinkSync(marker(id))
        return info(false, "沙箱已关闭")
      }
      if (!ready) throw new Error("需要 GNU/Linux、/usr/bin/bwrap 和支持 permission.assert 的 OpenCode")
      const next = createBox(directory, tools, identity)
      try {
        await probe(next)
        mkdirSync(dir, { recursive: true, mode: 0o700 })
        writeFileSync(marker(id), JSON.stringify({ root: next.root, tools, identity }), { flag: "wx", mode: 0o600 })
        boxes.set(id, next)
      } catch (error) {
        cleanup(next)
        throw error
      }
      return info(true, `沙箱已开启 · ${next.exchange}`)
    } finally { busy.delete(id) }
  }
  return { active, configure, dispose: () => Promise.all([before.dispose(), after.dispose(), transform.dispose()]) }
}
