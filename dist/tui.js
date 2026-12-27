// tui.tsx
import { createComponent as _$createComponent } from "@opentui/solid";
import { use as _$use } from "@opentui/solid";
import { createTextNode as _$createTextNode } from "@opentui/solid";
import { memo as _$memo } from "@opentui/solid";
import { effect as _$effect } from "@opentui/solid";
import { insertNode as _$insertNode } from "@opentui/solid";
import { insert as _$insert } from "@opentui/solid";
import { setProp as _$setProp } from "@opentui/solid";
import { createElement as _$createElement } from "@opentui/solid";
import { Plugin } from "@opencode/plugin/tui";

// rpc.ts
import { Rpc } from "@opencode/plugin/rpc";
var modelRef = {
  type: "object",
  properties: {
    providerID: { type: "string" },
    id: { type: "string" }
  },
  required: ["providerID", "id"],
  additionalProperties: false
};
var decision = {
  type: "object",
  properties: {
    time: { type: "string" },
    sessionID: { type: "string" },
    action: { type: "string" },
    resources: { type: "array", items: { type: "string" } },
    verdict: { type: "string", enum: ["allow", "deny", "escalate", "fail-closed"] },
    reason: { type: "string" },
    latencyMs: { type: "number" }
  },
  required: ["time", "sessionID", "action", "resources", "verdict", "reason", "latencyMs"],
  additionalProperties: false
};
var emptyObject = {
  type: "object",
  additionalProperties: false
};
var statusInput = {
  type: "object",
  properties: {
    // Optional: when present, `enabled` reflects that session's override
    // (per-session switch) instead of the global default.
    sessionID: { type: "string" }
  },
  additionalProperties: false
};
var statusOutput = {
  type: "object",
  properties: {
    sandbox: { type: "boolean" },
    enabled: { type: "boolean" },
    judgeAuto: { type: "boolean" },
    judge: { anyOf: [{ type: "null" }, modelRef] },
    judge2: { anyOf: [{ type: "null" }, modelRef] },
    twoStage: { type: "boolean" },
    subagents: { type: "string", enum: ["ask", "classify"] },
    escalate: {
      type: "object",
      properties: {
        consecutive: { type: "number" },
        total: { type: "number" }
      },
      required: ["consecutive", "total"],
      additionalProperties: false
    },
    timeoutMs: { type: "number" },
    skipActions: { type: "array", items: { type: "string" } }
  },
  required: ["enabled", "judgeAuto", "judge", "judge2", "twoStage", "subagents", "escalate", "timeoutMs", "skipActions"],
  additionalProperties: false
};
var toggleInput = {
  type: "object",
  properties: {
    enabled: { type: "boolean" },
    // When present, toggles only this session instead of the global default.
    sessionID: { type: "string" }
  },
  additionalProperties: false
};
var toggleOutput = {
  type: "object",
  properties: {
    enabled: { type: "boolean" }
  },
  required: ["enabled"],
  additionalProperties: false
};
var decisionsInput = {
  type: "object",
  properties: {
    sessionID: { type: "string" },
    limit: { type: "number" }
  },
  additionalProperties: false
};
var decisionsOutput = {
  type: "object",
  properties: {
    decisions: { type: "array", items: decision }
  },
  required: ["decisions"],
  additionalProperties: false
};
var clearInput = {
  type: "object",
  properties: {
    sessionID: { type: "string" }
  },
  additionalProperties: false
};
var clearOutput = {
  type: "object",
  properties: {
    cleared: { type: "number" }
  },
  required: ["cleared"],
  additionalProperties: false
};
var configEvent = {
  type: "object",
  properties: {
    enabled: { type: "boolean" },
    sessionID: { type: "string" },
    judge: modelRef,
    judge2: modelRef
  },
  required: ["enabled"],
  additionalProperties: false
};
var AutoApprove = Rpc.define({
  id: "auto-approve",
  methods: {
    sandbox: {
      input: { type: "object", properties: { sessionID: { type: "string" }, directory: { type: "string" }, enabled: { type: "boolean" }, confirmation: { type: "string" } }, additionalProperties: false },
      output: { type: "object", properties: { enabled: { type: "boolean" }, details: { type: "string" }, confirmation: { type: "string" } }, required: ["enabled", "details", "confirmation"], additionalProperties: false }
    },
    status: {
      input: statusInput,
      output: statusOutput
    },
    toggle: {
      input: toggleInput,
      output: toggleOutput
    },
    setJudge: {
      input: modelRef,
      output: modelRef,
      errors: {
        invalid: emptyObject,
        unknown_model: emptyObject
      }
    },
    clearJudge: {
      input: emptyObject,
      output: emptyObject
    },
    setJudge2: {
      input: modelRef,
      output: modelRef,
      errors: {
        invalid: emptyObject,
        unknown_model: emptyObject
      }
    },
    decisions: {
      input: decisionsInput,
      output: decisionsOutput
    },
    clear: {
      input: clearInput,
      output: clearOutput
    }
  },
  events: {
    blocked: { schema: { type: "object", properties: { sessionID: { type: "string" }, tool: { type: "string" } }, required: ["sessionID", "tool"] } },
    decision: { schema: decision },
    config: { schema: configEvent }
  }
});

// tui.tsx
import { createEffect, createSignal } from "solid-js";
var VERDICT_ICON = {
  allow: "\u2713",
  deny: "\u2717",
  escalate: "!",
  "fail-closed": "!"
};
var short = (text, max) => text.length > max ? text.slice(0, max - 1) + "\u2026" : text;
var shortModel = (id) => id.split("/").pop() ?? id;
var themeColors = (theme) => {
  const root = theme;
  const text = root?.text ?? {};
  const hue = root?.hue ?? {};
  const green = hue.green ?? {};
  const pick = (value) => typeof value === "string" ? value : void 0;
  const flat = (name) => pick(root?.[name]);
  const nested = (name) => pick(text[name]);
  return {
    default: flat("text") ?? nested("default") ?? nested("text"),
    subdued: flat("textMuted") ?? flat("muted") ?? nested("muted") ?? nested("subdued") ?? nested("dim") ?? "#7f849c",
    success: flat("success") ?? nested("success") ?? pick(green[400]) ?? pick(hue.accent) ?? "#a6e3a1",
    danger: flat("error") ?? flat("danger") ?? nested("danger") ?? nested("error") ?? "#f38ba8",
    warning: flat("warning") ?? nested("warning") ?? "#f9e2af"
  };
};
var asResult = (value) => typeof value === "object" && value !== null && !("error" in value) ? value : void 0;
var tui_default = Plugin.define({
  id: "auto-approve",
  async setup(context) {
    const rpc = context.client.rpc(AutoApprove);
    const colors = () => themeColors(context.theme);
    const [statuses, setStatuses] = createSignal(/* @__PURE__ */ new Map());
    const statusFor = (sessionID2) => statuses().get(sessionID2);
    const [flash, setFlash] = createSignal(void 0);
    const [sessionID, setSessionID] = createSignal(void 0);
    const [revision, setRevision] = createSignal(0);
    const [tick, setTick] = createSignal(0);
    const tickTimer = setInterval(() => setTick((value) => value + 1), 5e3);
    let flashTimer;
    const refreshStatus = async (sessionID2) => {
      try {
        const result = asResult(await rpc.status({
          sessionID: sessionID2
        }));
        if (result !== void 0) {
          setStatuses((previous) => {
            const next = new Map(previous);
            next.set(sessionID2, result);
            return next;
          });
        }
      } catch {
      }
    };
    void refreshStatus();
    const showFlash = (decision2) => {
      setFlash(decision2);
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => setFlash(void 0), 8e3);
    };
    const handleDecision = (decision2) => {
      setRevision((value) => value + 1);
      const current = sessionID();
      if (current !== void 0 && decision2.sessionID !== current) return;
      showFlash(decision2);
    };
    const unsubscribeEvents = [rpc.events.on("blocked", (event) => {
      const data = event.data;
      if (data.sessionID === sessionID()) context.ui.toast.show({
        variant: "warning",
        message: `Sandbox \u5DF2\u62E6\u622A\u672A\u9002\u914D\u5DE5\u5177\uFF1A${data.tool}`
      });
    }), rpc.events.on("decision", (event) => handleDecision(event.data)), rpc.events.on("config", (event) => {
      const data = event.data;
      void refreshStatus(data.sessionID);
      const current = sessionID();
      if (current !== void 0) void refreshStatus(current);
    })];
    const toggle = async (target, scope = "session") => {
      const current = sessionID();
      try {
        const input = scope === "default" ? {
          enabled: target
        } : {
          enabled: target,
          sessionID: current
        };
        const result = asResult(await rpc.toggle(input));
        if (result === void 0) return;
        if (scope === "default" && current !== void 0) await refreshStatus();
        await refreshStatus(current);
      } catch {
      }
    };
    const setJudgeStage = async (stage, providerID, modelID) => {
      const call = stage === 1 ? rpc.setJudge : rpc.setJudge2;
      try {
        const result = asResult(await call({
          providerID,
          id: modelID
        }));
        if (result === void 0) return;
        await refreshStatus();
      } catch {
      }
    };
    let sandboxPending = false;
    const sandbox = async (arg = "") => {
      if (sandboxPending) return;
      const current = sessionID();
      const toast = (message, error = false) => context.ui.toast.show({
        title: "Sandbox",
        message,
        variant: error ? "error" : "info",
        duration: 7e3
      });
      const location = context.location ?? context.data.location.default();
      const stillHere = () => current === sessionID() && (current !== void 0 || context.ui.router.current().type === "home" && (context.location ?? context.data.location.default())?.directory === location?.directory);
      if (!["", "status", "on", "off"].includes(arg)) return toast("/aa sandbox [on|off|status]", true);
      sandboxPending = true;
      try {
        const state = asResult(await rpc.sandbox(current ? {
          sessionID: current
        } : {
          directory: location?.directory
        }));
        if (!stillHere()) return;
        if (!state) throw new Error("\u6C99\u7BB1\u72B6\u6001\u4E0D\u53EF\u7528");
        const enabled = arg === "" ? !state.enabled : arg === "on";
        if (arg === "status" || state.enabled === enabled) return toast(`${state.enabled ? "ON" : "OFF"} \xB7 ${state.details}`);
        const ok = await context.ui.dialog.confirm({
          title: !current ? "\u65B0\u5EFA\u4F1A\u8BDD\u5E76\u5F00\u542F\u6C99\u7BB1\uFF1F" : enabled ? "\u5F00\u542F\u5DE5\u5177\u6C99\u7BB1\uFF1F" : "\u5173\u95ED\u5DE5\u5177\u6C99\u7BB1\uFF1F",
          message: enabled ? `${state.details}
\u9879\u76EE\u53EF\u8BFB\u5199\uFF0C\u7F51\u7EDC\u5171\u4EAB\uFF0CHOME=/tmp\u3002\u7B2C\u4E09\u65B9\u5DE5\u5177\u3001MCP\u3001Code Mode \u548C\u5B50\u4EE3\u7406\u5C06\u88AB\u62E6\u622A\u3002\u5BBF\u4E3B\u63D2\u4EF6\u4ECD\u8FD0\u884C\u3002\u8BF7\u5148\u7ED3\u675F\u540E\u53F0\u4EFB\u52A1\u3002` : "\u540E\u7EED\u5DE5\u5177\u5C06\u6062\u590D\u5BBF\u4E3B\u673A\u6267\u884C\u3002\u6E05\u7406\u4E34\u65F6 HOME\uFF0C\u4FDD\u7559\u9879\u76EE\u548C\u4EA4\u6362\u76EE\u5F55\u3002"
        });
        if (!ok || !stillHere()) return;
        const target = current ?? (await context.client.session.create({
          location
        })).id;
        const result = asResult(await rpc.sandbox({
          sessionID: target,
          enabled,
          confirmation: state.confirmation
        }));
        if (!result) throw new Error("\u5207\u6362\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u4F9D\u8D56\u53CA\u8FD0\u884C\u4E2D\u7684\u4EFB\u52A1");
        if (!current && result.enabled && stillHere()) context.ui.router.navigate({
          type: "session",
          sessionID: target
        });
        toast(result.details, result.enabled !== enabled);
        await refreshStatus(target);
      } catch (error) {
        toast(String(error), true);
      } finally {
        sandboxPending = false;
      }
    };
    const runCommand = async (input) => {
      const args = input.trim();
      if (args === "") return void toggle();
      const [command, ...rest] = args.split(/\s+/);
      const argument = rest.join(" ");
      switch (command?.toLowerCase()) {
        case "sandbox":
          return sandbox(argument.toLowerCase());
        case "on":
          return void toggle(true);
        case "off":
          return void toggle(false);
        case "newoff":
          return void toggle(false, "default");
        case "newon":
          return void toggle(true, "default");
        case "status":
          return;
        case "log":
          context.ui.panel.open("auto-approve.log");
          return;
        case "clear": {
          try {
            await rpc.clear({});
            setRevision((value) => value + 1);
          } catch {
          }
          return;
        }
        case "model":
        case "model2": {
          const stage = command.toLowerCase() === "model2" ? 2 : 1;
          const value = argument.trim();
          if (stage === 1 && value === "") {
            return void pickJudge();
          }
          const separator = value.indexOf("/");
          if (separator <= 0) return;
          return void setJudgeStage(stage, value.slice(0, separator), value.slice(separator + 1));
        }
        default:
          return;
      }
    };
    const unsubscribeKeymap = context.ui.slot({
      append: "app",
      render: () => {
        context.keymap.layer(() => ({
          mode: "global",
          priority: 10,
          commands: [{
            id: "auto-approve.command",
            title: "Auto-approve: toggle / configure the permission classifier",
            group: "Auto-approve",
            slash: {
              name: "auto-approve",
              aliases: ["aa", "approval"],
              arguments: true
            },
            palette: true,
            suggested: true,
            enabled: () => true,
            run: (input) => void runCommand(input ?? "")
          }]
        }));
        return null;
      }
    });
    let lastStatusSession;
    let lastStatusAttempt = 0;
    const unsubscribeBadge = context.ui.slot({
      prepend: "prompt.footer",
      render: (input) => {
        tick();
        setSessionID(input.sessionID);
        if (input.sessionID !== void 0) {
          const known = statusFor(input.sessionID) !== void 0;
          const now = Date.now();
          if (!known && (input.sessionID !== lastStatusSession || now - lastStatusAttempt > 4e3)) {
            lastStatusSession = input.sessionID;
            lastStatusAttempt = now;
            void refreshStatus(input.sessionID);
          }
        }
        const c = colors();
        const f = flash();
        const home = input.sessionID === void 0;
        if (!home && f !== void 0 && f.sessionID === input.sessionID) {
          const allowed = f.verdict === "allow";
          return (() => {
            var _el$ = _$createElement("box"), _el$2 = _$createElement("text");
            _$insertNode(_el$, _el$2);
            _$setProp(_el$, "onMouseDown", () => void toggle());
            _$insert(_el$2, () => `${VERDICT_ICON[f.verdict] ?? "!"} auto-approve ${f.action}${allowed ? ` \xB7 ${(f.latencyMs / 1e3).toFixed(1)}s` : ""}`);
            _$effect((_$p) => _$setProp(_el$2, "fg", allowed ? c.success : f.verdict === "deny" ? c.danger : c.warning, _$p));
            return _el$;
          })();
        }
        const s = statusFor(input.sessionID);
        const enabled = s?.enabled ?? statusFor(void 0)?.enabled ?? true;
        const compact = home && context.renderer.width < 90;
        const approvalLabel = compact ? "aa" : "auto";
        const sandboxLabel = compact ? "box" : "sandbox";
        return (() => {
          var _el$3 = _$createElement("box"), _el$4 = _$createElement("box"), _el$5 = _$createElement("text"), _el$6 = _$createElement("box"), _el$7 = _$createElement("text");
          _$insertNode(_el$3, _el$4);
          _$insertNode(_el$3, _el$6);
          _$setProp(_el$3, "flexDirection", "row");
          _$setProp(_el$3, "flexShrink", 0);
          _$setProp(_el$3, "gap", home ? 2 : 1);
          _$insertNode(_el$4, _el$5);
          _$setProp(_el$4, "flexDirection", "row");
          _$setProp(_el$4, "onMouseDown", () => void toggle());
          _$insert(_el$4, home ? (() => {
            var _el$8 = _$createElement("text");
            _$insert(_el$8, s === void 0 ? "\xB7 " : enabled ? "\u25CF " : "\u25CB ");
            _$effect((_$p) => _$setProp(_el$8, "fg", s === void 0 ? c.subdued : enabled ? c.success : c.subdued, _$p));
            return _el$8;
          })() : null, _el$5);
          _$insert(_el$5, home ? approvalLabel : `${enabled ? "[\u2713]" : "[ ]"} auto-approve`);
          _$insertNode(_el$6, _el$7);
          _$setProp(_el$6, "flexDirection", "row");
          _$setProp(_el$6, "onMouseUp", (event) => {
            if (event.button !== 0 || sandboxPending) return;
            event.stopPropagation();
            const current = input.sessionID;
            setTimeout(() => {
              if (current === sessionID()) void sandbox();
            }, 0);
          });
          _$insert(_el$6, home ? (() => {
            var _el$9 = _$createElement("text");
            _$insertNode(_el$9, _$createTextNode(`\u25CB `));
            _$effect((_$p) => _$setProp(_el$9, "fg", c.subdued, _$p));
            return _el$9;
          })() : null, _el$7);
          _$insert(_el$7, () => home ? sandboxLabel : ` ${s ? s.sandbox ? "[\u2713]" : "[ ]" : "[?]"} sandbox`);
          _$effect((_p$) => {
            var _v$ = home ? c.default : enabled ? c.success : c.default, _v$2 = home ? c.default : s?.sandbox ? c.success : c.subdued;
            _v$ !== _p$.e && (_p$.e = _$setProp(_el$5, "fg", _v$, _p$.e));
            _v$2 !== _p$.t && (_p$.t = _$setProp(_el$7, "fg", _v$2, _p$.t));
            return _p$;
          }, {
            e: void 0,
            t: void 0
          });
          return _el$3;
        })();
      }
    });
    const LogPanel = (props) => {
      const [items, setItems] = createSignal([]);
      const [error, setError] = createSignal(void 0);
      let scrollRef;
      const refresh = async () => {
        try {
          const result = asResult(await rpc.decisions({
            sessionID: props.sessionID,
            limit: 200
          }));
          if (result === void 0) {
            setError("decision log unavailable \u2014 server plugin not reachable");
            return;
          }
          setError(void 0);
          setItems(result.decisions);
        } catch {
          setError("decision log unavailable \u2014 server plugin not reachable");
        }
      };
      createEffect(() => {
        revision();
        void refresh();
      });
      context.keymap.layer(() => ({
        mode: "global",
        commands: [{
          id: "auto-approve.panel.refresh",
          title: "Refresh decisions",
          bind: "r",
          enabled: () => context.ui.panel.current() !== void 0,
          run: () => void refresh()
        }, {
          id: "auto-approve.panel.up",
          title: "Scroll up",
          bind: "up",
          enabled: () => context.ui.panel.current() !== void 0,
          run: () => scrollRef?.scrollBy?.(-1)
        }, {
          id: "auto-approve.panel.down",
          title: "Scroll down",
          bind: "down",
          enabled: () => context.ui.panel.current() !== void 0,
          run: () => scrollRef?.scrollBy?.(1)
        }, {
          id: "auto-approve.panel.up.k",
          title: "Scroll up (k)",
          bind: "k",
          enabled: () => context.ui.panel.current() !== void 0,
          run: () => scrollRef?.scrollBy?.(-1)
        }, {
          id: "auto-approve.panel.down.j",
          title: "Scroll down (j)",
          bind: "j",
          enabled: () => context.ui.panel.current() !== void 0,
          run: () => scrollRef?.scrollBy?.(1)
        }, {
          id: "auto-approve.panel.pgup",
          title: "Page up",
          bind: "pageup",
          enabled: () => context.ui.panel.current() !== void 0,
          run: () => scrollRef?.scrollBy?.(-10)
        }, {
          id: "auto-approve.panel.pgdown",
          title: "Page down",
          bind: "pagedown",
          enabled: () => context.ui.panel.current() !== void 0,
          run: () => scrollRef?.scrollBy?.(10)
        }, {
          id: "auto-approve.panel.close",
          title: "Close auto-approve panel",
          bind: "escape",
          enabled: () => context.ui.panel.current() !== void 0,
          run: () => props.onClose()
        }, {
          id: "auto-approve.panel.close.q",
          title: "Close auto-approve panel (q)",
          bind: "q",
          enabled: () => context.ui.panel.current() !== void 0,
          run: () => props.onClose()
        }]
      }));
      const width = Math.max(24, props.width ?? 80);
      const row = (entry) => short(`${entry.time.slice(11, 19)}  ${VERDICT_ICON[entry.verdict] ?? "!"} ${entry.verdict.padEnd(11)} ${entry.action}  ${entry.resources.join(" ")}`, width);
      const detail = (entry) => entry.reason === "" ? "" : `    ${short(entry.reason, Math.max(12, width - 5))}`;
      const ordered = () => items().slice().reverse();
      const c = colors();
      return (() => {
        var _el$1 = _$createElement("box"), _el$10 = _$createElement("text");
        _$insertNode(_el$1, _el$10);
        _$setProp(_el$1, "flexGrow", 1);
        _$setProp(_el$1, "flexDirection", "column");
        _$insert(_el$10, () => short("auto-approve \xB7 \u2191\u2193/jk scroll \xB7 pgup/pgdn \xB7 r refresh \xB7 q close", width));
        _$insert(_el$1, (() => {
          var _c$ = _$memo(() => error() !== void 0);
          return () => _c$() ? (() => {
            var _el$11 = _$createElement("text");
            _$insert(_el$11, () => short(error() ?? "", width));
            _$effect((_$p) => _$setProp(_el$11, "fg", c.danger, _$p));
            return _el$11;
          })() : _$memo(() => items().length === 0)() ? (() => {
            var _el$12 = _$createElement("text");
            _$insertNode(_el$12, _$createTextNode(`no decisions recorded yet`));
            _$effect((_$p) => _$setProp(_el$12, "fg", c.subdued, _$p));
            return _el$12;
          })() : (() => {
            var _el$14 = _$createElement("scrollbox");
            _$use((element) => {
              scrollRef = element;
            }, _el$14);
            _$setProp(_el$14, "flexGrow", 1);
            _$setProp(_el$14, "scrollY", true);
            _$setProp(_el$14, "stickyScroll", true);
            _$setProp(_el$14, "stickyStart", "top");
            _$insert(_el$14, () => ordered().map((entry) => (() => {
              var _el$15 = _$createElement("box"), _el$16 = _$createElement("text");
              _$insertNode(_el$15, _el$16);
              _$insert(_el$16, () => row(entry));
              _$insert(_el$15, (() => {
                var _c$2 = _$memo(() => entry.verdict === "allow");
                return () => _c$2() ? null : (() => {
                  var _el$17 = _$createElement("text");
                  _$insert(_el$17, () => detail(entry));
                  _$effect((_$p) => _$setProp(_el$17, "fg", entry.verdict === "deny" ? c.danger : c.warning, _$p));
                  return _el$17;
                })();
              })(), null);
              _$effect((_$p) => _$setProp(_el$16, "fg", entry.verdict === "allow" ? c.default : entry.verdict === "deny" ? c.danger : c.warning, _$p));
              return _el$15;
            })()));
            return _el$14;
          })();
        })(), null);
        _$effect((_$p) => _$setProp(_el$10, "fg", c.subdued, _$p));
        return _el$1;
      })();
    };
    const modelOptions = () => (context.data.location?.model?.list?.() ?? []).map((model) => ({
      title: `${model.providerID}/${model.modelID}`,
      value: `${model.providerID}/${model.modelID}`,
      category: model.providerID
    })).sort((a, b) => a.title.localeCompare(b.title));
    const pickJudge = async () => {
      const current = sessionID();
      const s = statusFor(current);
      const pinned = s !== void 0 && s.judgeAuto === false && s.judge !== null ? `${s.judge.providerID}/${s.judge.id}` : "auto";
      try {
        const choice = await context.ui.dialog.select({
          title: "auto-approve \xB7 judge model",
          placeholder: "auto, or type to pick a model",
          current: pinned,
          options: [{
            title: "auto \u2014 follow the session model",
            value: "auto",
            description: "judge with whatever model this conversation is using"
          }, ...modelOptions()]
        });
        if (choice === void 0) return;
        if (choice === "auto") {
          await rpc.clearJudge({});
        } else {
          const separator = choice.indexOf("/");
          if (separator <= 0) return;
          await rpc.setJudge({
            providerID: choice.slice(0, separator),
            id: choice.slice(separator + 1)
          });
        }
        await refreshStatus(current);
      } catch {
      }
    };
    const unsubscribePanel = context.ui.slot({
      append: "session.panel",
      render: (panel) => panel.name === "auto-approve.log" ? _$createComponent(LogPanel, {
        get sessionID() {
          return panel.sessionID;
        },
        get width() {
          return panel.width;
        },
        get onClose() {
          return panel.close;
        }
      }) : null
    });
    const unsubscribeFloatingClose = context.ui.slot({
      append: "app",
      render: () => {
        if (context.ui.panel.current() === void 0) return null;
        return (() => {
          var _el$18 = _$createElement("box"), _el$19 = _$createElement("box"), _el$20 = _$createElement("text");
          _$insertNode(_el$18, _el$19);
          _$setProp(_el$18, "position", "absolute");
          _$setProp(_el$18, "top", 0);
          _$setProp(_el$18, "right", 0);
          _$insertNode(_el$19, _el$20);
          _$setProp(_el$19, "onMouseDown", () => context.ui.panel.close());
          _$insertNode(_el$20, _$createTextNode(`[\u2715 close]`));
          _$effect((_$p) => _$setProp(_el$20, "fg", colors().danger, _$p));
          return _el$18;
        })();
      }
    });
    const SidebarInfo = (props) => {
      createEffect(() => {
        tick();
        void refreshStatus(props.sessionID);
      });
      const judge = () => {
        const resolved = statusFor(props.sessionID)?.judge;
        if (resolved !== null && resolved !== void 0) return shortModel(resolved.id);
        const model = context.data.session.get(props.sessionID)?.model;
        return model === void 0 ? "session model" : shortModel(model.id);
      };
      const c = colors();
      return (() => {
        var _el$22 = _$createElement("box"), _el$23 = _$createElement("text"), _el$25 = _$createElement("text");
        _$insertNode(_el$22, _el$23);
        _$insertNode(_el$22, _el$25);
        _$insertNode(_el$23, _$createTextNode(`auto-approve`));
        _$insert(_el$25, judge);
        _$effect((_p$) => {
          var _v$3 = c.default, _v$4 = c.subdued;
          _v$3 !== _p$.e && (_p$.e = _$setProp(_el$23, "fg", _v$3, _p$.e));
          _v$4 !== _p$.t && (_p$.t = _$setProp(_el$25, "fg", _v$4, _p$.t));
          return _p$;
        }, {
          e: void 0,
          t: void 0
        });
        return _el$22;
      })();
    };
    const unsubscribeSidebar = context.ui.slot({
      append: "sidebar.content",
      render: (input) => _$createComponent(SidebarInfo, {
        get sessionID() {
          return input.sessionID;
        }
      })
    });
    return () => {
      clearTimeout(flashTimer);
      clearInterval(tickTimer);
      unsubscribeEvents.forEach((stop) => stop());
      unsubscribeKeymap();
      unsubscribeBadge();
      unsubscribePanel();
      unsubscribeFloatingClose();
      unsubscribeSidebar();
    };
  }
});
export {
  tui_default as default
};
