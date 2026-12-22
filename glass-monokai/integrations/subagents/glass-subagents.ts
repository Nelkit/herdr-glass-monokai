// Pi extension: notes each running sub-agent of the "subagent" tool on the Herdr terminal of
// this agent, as a label "glass.sub.<id>=<name>", which the Glass Monokai sidebar draws as a branch.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const DONE = new Set(["completed", "failed", "aborted"]);

export default function (pi: ExtensionAPI) {
	const terminal = process.env.HC_TERMINAL_ID;
	if (!terminal) return;
	const local = join(homedir(), ".local/bin/hc");
	const hc = existsSync(local) ? local : "hc";
	const calls = new Map<string, Map<string, string>>(); // tool call -> label key -> name
	let writes: Promise<unknown> = Promise.resolve(); // one at a time, so a stop never overtakes its start

	const run = (args: string[]) =>
		new Promise<string>((resolve) => execFile(hc, args, { timeout: 5000 }, (error, out) => resolve(error ? "" : out)));
	const write = (key: string, name: string) => (writes = writes.then(() => run(["label", terminal, `${key}=${name}`])));

	const set = (call: string, index: number, name: string | undefined) => {
		const labels = calls.get(call) ?? new Map<string, string>();
		calls.set(call, labels);
		const key = `glass.sub.${call.replace(/[^A-Za-z0-9_-]/g, "")}-${index}`;
		if ((labels.get(key) ?? "") === (name ?? "")) return;
		if (name) labels.set(key, name);
		else labels.delete(key);
		write(key, name ?? "");
	};

	const clear = async () => {
		calls.clear();
		let labels: Record<string, string> = {};
		try {
			labels = JSON.parse(await run(["get", terminal])).labels ?? {};
		} catch {}
		for (const [key, value] of Object.entries(labels)) if (key.startsWith("glass.sub.") && value) write(key, "");
		await writes;
	};

	// Sub-agents are Pi processes without a UI that inherit this terminal: they must not touch it.
	pi.on("session_start", async (_event, ctx) => {
		if (ctx.hasUI) await clear();
	});
	pi.on("session_shutdown", async (_event, ctx) => {
		if (ctx.hasUI) await clear();
	});

	pi.on("tool_execution_start", (event, ctx) => {
		if (!ctx.hasUI || event.toolName !== "subagent") return;
		const { agent, tasks, chain } = event.args ?? {};
		const first = chain?.length ? [chain[0]] : tasks?.length ? tasks : agent ? [{ agent }] : [];
		first.forEach((task: { agent?: string }, i: number) => set(event.toolCallId, i, task.agent));
	});
	pi.on("tool_execution_update", (event, ctx) => {
		if (!ctx.hasUI || event.toolName !== "subagent") return;
		const results = event.partialResult?.details?.results ?? [];
		results.forEach((result: { agent?: string; status?: string }, i: number) => {
			if (DONE.has(result.status ?? "")) set(event.toolCallId, i, undefined);
			else if (result.status === "running") set(event.toolCallId, i, result.agent);
		});
	});
	pi.on("tool_execution_end", (event) => {
		for (const key of calls.get(event.toolCallId)?.keys() ?? []) write(key, "");
		calls.delete(event.toolCallId);
	});
}
