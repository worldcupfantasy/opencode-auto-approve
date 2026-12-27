import path from "node:path"
import { run, type Box } from "./linux.js"

export const supported = new Set(["shell", "read", "glob", "grep", "write", "edit", "patch"])

function text(value: unknown) {
  if (typeof value !== "string" || value.includes("\0")) throw new Error("Sandbox: invalid text argument")
  return value
}

function target(box: Box, raw: unknown) {
  const file = path.resolve("/workspace", text(raw))
  if (file === box.root || file.startsWith(box.root + "/")) return "/workspace" + file.slice(box.root.length)
  if (/^\/(workspace|tmp)(\/|$)/.test(file)) return file
  throw new Error("Sandbox: use /workspace or /tmp")
}

// Parse a conservative subset of the OpenCode patch format. Apply edits inside bwrap only.
type Change = { kind: string; file: string; lines: string[] }
function changes(box: Box, patch: string): Change[] {
  const lines = patch.trimEnd().split(/\r?\n/)
  if (lines.shift() !== "*** Begin Patch" || lines.pop() !== "*** End Patch") throw new Error("Invalid patch")
  const result: Change[] = []
  for (const line of lines) {
    const header = /^\*\*\* (Add|Update|Delete) File: (.+)$/.exec(line)
    if (header) result.push({ kind: header[1], file: target(box, header[2]), lines: [] })
    else if (result.length && /^(?:[ +\-]|@@|\*\*\* End of File$)/.test(line)) result.at(-1)!.lines.push(line)
    else throw new Error("Unsupported patch; use separate file updates")
  }
  if (!result.length) throw new Error("Empty patch")
  return result
}

// Constant script, with untrusted arguments passed as data. Never import code from the project.
const writer = String.raw`
const fs = require('node:fs'), path = require('node:path')
const edits = JSON.parse(process.argv[1])
const plans = edits.map(({kind,file,lines,content,oldString,newString,replaceAll}) => {
  if (kind === 'Add') {
    if (fs.existsSync(file) || lines.some(l=>!l.startsWith('+'))) throw Error('Invalid add: '+file)
    content = lines.map(l=>l.slice(1)).join('\n')+'\n'
  } else if (kind === 'Update' || kind === 'Edit') {
    const before = fs.readFileSync(file,'utf8')
    if (kind === 'Edit') {
      if (!oldString || !before.includes(oldString) || (!replaceAll && before.indexOf(oldString)!==before.lastIndexOf(oldString))) throw Error('Edit needs a matching, unambiguous string')
      content = before.split(oldString).join(newString)
    } else {
      const eol = before.includes('\r\n')?'\r\n':'\n'
      const source = before.split(eol)
      let cursor = 0, chunk = []
      function apply() {
        if (!chunk.length) return
        const old = chunk.filter(l=>l[0]!=='+').map(l=>l.slice(1))
        const next = chunk.filter(l=>l[0]!=='-').map(l=>l.slice(1))
        const matches = []
        for(let i=cursor;i<=source.length-old.length;i++) if(old.every((l,j)=>source[i+j]===l)) matches.push(i)
        if (!old.length || matches.length!==1) throw Error('Patch needs unique matching context: '+file)
        source.splice(matches[0],old.length,...next)
        cursor = matches[0]+next.length
        chunk = []
      }
      for(const l of lines) if(l.startsWith('@@') || l==='*** End of File') apply(); else chunk.push(l)
      apply()
      content = source.join(eol)
    }
  }
  return {file,kind,content}
})
for(const {file,kind,content} of plans) {
  if(kind==='Delete') fs.unlinkSync(file)
  else {
    fs.mkdirSync(path.dirname(file),{recursive:true})
    fs.writeFileSync(file,content,{flag:kind==='Add'?'wx':'w'})
  }
  console.log(kind,file)
}`

export async function execute(box: Box, name: string, input: Record<string, unknown>,
  check: (action: string, resources: string[]) => Promise<void>, signal?: AbortSignal) {
  const resource = (file: string) => file.replace(/^\/workspace(?=\/|$)/, () => box.root)
  const invoke = (args: string[]) => run(box, args, "/workspace", 120000, signal)
  switch (name) {
    case "shell": {
      if (input.background) throw new Error("Sandbox: background execution disabled")
      const command = text(input.command)
      const cwd = target(box, input.workdir ?? ".")
      await check("shell", [command])
      const ms = typeof input.timeout === "number" ? Math.min(600000, Math.max(1, input.timeout)) : 120000
      return run(box, ["/bin/bash", "--noprofile", "--norc", "-c", command], cwd, ms, signal)
    }
    case "read": {
      const file = target(box, input.path ?? input.filePath)
      await check("read", [resource(file)])
      const start = Math.max(1, Math.floor(Number(input.offset ?? 1)))
      const end = start + Math.min(2000, Math.max(1, Math.floor(Number(input.limit ?? 2000)))) - 1
      return invoke(["/bin/sh", "-c", 'if test -d "$1"; then ls -1A -- "$1"; else nl -ba -- "$1"; fi | sed -n "$2"; test -r "$1"', "read", file, `${start},${end}p`])
    }
    case "glob":
    case "grep": {
      const pattern = text(input.pattern)
      const file = target(box, input.path ?? ".")
      await check(name, [pattern])
      await check("read", [resource(file)])
      const args = ["/usr/bin/rg", "--no-config", "--color=never"]
      if (name === "glob") args.push("--files", "-g", pattern)
      else {
        args.push("-nH", "-e", pattern)
        if (input.include) args.push("-g", text(input.include))
        if (input.literal) args.push("-F")
        if (input.caseSensitive === false) args.push("-i")
      }
      if (input.hidden) args.push("--hidden")
      const output = await invoke(["/bin/sh", "-c", '"$@" || test "$?" = 1', "search", ...args, "--", file])
      return output.split("\n").slice(0, Number(input.limit ?? 100)).join("\n") || "No matches"
    }
    case "write":
    case "edit":
    case "patch": {
      const edits = name === "patch" ? changes(box, text(input.patchText)) : [{
        file: target(box, input.filePath ?? input.path),
        ...(name === "write" ? { kind: "Write", content: text(input.content) } :
          { kind: "Edit", oldString: text(input.oldString), newString: text(input.newString), replaceAll: input.replaceAll === true }),
      }]
      const files = edits.map(edit => resource(edit.file))
      if (name !== "write") await check("read", files)
      await check("edit", files)
      return invoke(["/usr/bin/node", "-e", writer, JSON.stringify(edits)])
    }
    default: throw new Error(`Sandbox blocked: ${name}`)
  }
}
