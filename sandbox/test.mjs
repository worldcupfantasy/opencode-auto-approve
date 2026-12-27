import assert from "node:assert/strict"
import { test } from "node:test"
import fs from "node:fs"
import { build } from "esbuild"

test("session routing, permission enforcement and real bubblewrap execution", async t => {
  const root = fs.mkdtempSync("/tmp/opencode/aa-test-")
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  process.env.XDG_STATE_HOME = root + "/state"
  process.env.HOME = root + "/home"
  process.env.AA_TEST_SECRET = "private"
  const directory = root + "/project"
  fs.mkdirSync(directory)
  fs.mkdirSync(process.env.HOME)
  fs.writeFileSync(process.env.HOME + "/.gitconfig", "[user]\nname = Test\nemail = test@example.invalid\n")
  const { outputFiles } = await build({ entryPoints: ["sandbox/index.ts"], platform: "node", format: "esm", bundle: true, write: false })
  const { installSandbox } = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"))
  const hooks = {}, blocked = [], permissions = []
  const reg = { dispose: async () => {} }
  let tool
  const api = await installSandbox({
    session: { get: async ({sessionID}) => ({ location: { directory }, parentID: sessionID === "child" ? "main" : undefined }) },
    permission: { assert: async ({ action, resources }) => {
      permissions.push(action)
      if (resources[0].endsWith("forbidden")) throw Error("permission denied")
    } },
    tool: { hook(name, cb) { hooks[name] = cb; return reg }, transform(cb) { cb({ add(info) { tool = info } }); return reg } },
  }, (_, name) => blocked.push(name))
  const change = async enabled => {
    const { confirmation } = await api.configure({sessionID:"main"})
    return api.configure({sessionID:"main", enabled, confirmation})
  }
  const call = async (name, input, sessionID = "main") => {
    const event = { sessionID, id: crypto.randomUUID(), tool:name, input }
    await hooks["execute.before"](event)
    try {
      if (event.tool !== tool.name) return event.tool
      return (await tool.execute(event.input, event)).content
    } finally { await hooks["execute.after"](event) }
  }
  assert.equal(await call("shell",{}), "shell")
  const preview = await api.configure({ directory })
  assert.equal(preview.enabled, false)
  await assert.rejects(api.configure({directory, enabled:true, confirmation:preview.confirmation}))
  const result = await api.configure({sessionID:"main", enabled:true, confirmation:preview.confirmation})
  assert.equal((await api.configure({directory})).enabled,false)
  const exchange = result.details.split(" · ").at(-1)
  t.after(() => fs.rmSync(exchange, { recursive:true, force:true }))
  t.after(() => api.dispose())
  assert.equal(await call("shell",{},"other"), "shell")
  for (const name of ["execute", "mcp_test", "subagent", "unknown"]) assert.equal(await call(name,{}), "aa_sandbox_blocked")
  assert.equal(blocked.length,4)
  const shell = command => call("shell",{command},"child")
  assert.equal(await shell('echo "$PWD:$HOME:$USER:$AA_TEST_SECRET"; test ! -e /home && test ! -e /proc/self'), "/workspace:/tmp:sandbox:\n")
  await shell("echo hello > /tmp/opencode/shared; echo ok > /tmp/cache-test")
  assert.equal(fs.readFileSync(exchange + "/shared","utf8"),"hello\n")
  assert.equal(await shell("cat /tmp/cache-test"),"ok\n")
  await assert.rejects(call("read", {path: "/etc/passwd"}), /workspace/)
  await assert.rejects(call("write", {path: "forbidden",content:"x"}), /permission denied/)
  assert.equal(fs.existsSync(directory+"/forbidden"),false)
  await call("write",{path:"a.txt",content:"one\n"})
  await call("edit",{path:"a.txt",oldString:"one",newString:"two"})
  await call("patch",{patchText:"*** Begin Patch\n*** Update File: a.txt\n@@\n-two\n+three\n*** End Patch"})
  assert.match(await call("read",{path:directory+"/a.txt"}),/three/)
  assert.match(await call("glob",{pattern:"*.txt"}),/a.txt/)
  assert.match(await call("grep",{pattern:"three"}),/a.txt/)
  assert.match(await shell("git init -q && git add a.txt && git commit -qm test && git log -1 --format=%ae"),/test@example.invalid/)
  assert.ok(permissions.includes("edit"))
  await change(false)
  assert.equal(await call("mcp_test",{}),"mcp_test")
  assert.ok(fs.existsSync(exchange+"/shared"))
})
