import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const APP_ROOT = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"..",
);
const SERVER_ENTRY = path.join(APP_ROOT, ".output", "server", "index.mjs");
const STARTUP_TIMEOUT_MS = 15_000;
const SHUTDOWN_TIMEOUT_MS = 8_000;

function getAvailablePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = net.createServer();
		server.unref();
		server.once("error", reject);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			if (!address || typeof address === "string") {
				server.close(() => reject(new Error("Failed to resolve free port")));
				return;
			}
			const { port } = address;
			server.close((error) => {
				if (error) {
					reject(error);
					return;
				}
				resolve(port);
			});
		});
	});
}

function buildProductionEnv(
	port: number,
	dbPath: string,
): Record<string, string> {
	const env: Record<string, string> = {};
	for (const [key, value] of Object.entries(process.env)) {
		if (value === undefined || key === "CI" || key === "TEST") {
			continue;
		}
		env[key] = value;
	}
	env.NODE_ENV = "production";
	env.NITRO_HOST = "127.0.0.1";
	env.NITRO_PORT = String(port);
	env.DATABASE_URL = `file:${dbPath}`;
	env.BETTER_AUTH_BASE_URL = `http://127.0.0.1:${port}`;
	env.BETTER_AUTH_SECRET = "shutdown-verification-test-secret-0123456789";
	return env;
}

function runCommand(
	cmd: string,
	args: string[],
	env: Record<string, string>,
): Promise<void> {
	return new Promise((resolve, reject) => {
		const child = spawn(cmd, args, {
			cwd: APP_ROOT,
			env,
			stdio: ["ignore", "pipe", "pipe"],
		});
		let stderr = "";
		child.stderr.on("data", (chunk: Buffer) => {
			stderr += chunk.toString();
		});
		child.once("error", reject);
		child.once("exit", (code, signal) => {
			if (code === 0) {
				resolve();
				return;
			}
			reject(
				new Error(
					`${cmd} ${args.join(" ")} failed (code=${String(code)}, signal=${String(signal)}): ${stderr.trim()}`,
				),
			);
		});
	});
}

async function waitForHealth(
	baseUrl: string,
	isAlive: () => boolean,
): Promise<void> {
	const deadline = Date.now() + STARTUP_TIMEOUT_MS;
	while (Date.now() < deadline) {
		if (!isAlive()) {
			throw new Error("Server exited before becoming healthy");
		}
		try {
			const response = await fetch(`${baseUrl}/api/health`);
			if (response.ok) {
				return;
			}
		} catch {
			// Server still starting
		}
		await sleep(100);
	}
	throw new Error(
		`Server did not become healthy within ${STARTUP_TIMEOUT_MS}ms`,
	);
}

async function runShutdownCycle(dbPath: string, cycle: number): Promise<void> {
	const port = await getAvailablePort();
	const baseUrl = `http://127.0.0.1:${port}`;
	const env = buildProductionEnv(port, dbPath);

	const child = spawn("bun", [SERVER_ENTRY], {
		cwd: APP_ROOT,
		env,
		stdio: ["ignore", "pipe", "pipe"],
	});

	let exited = false;
	let output = "";
	child.stdout.on("data", (chunk: Buffer) => {
		output += chunk.toString();
	});
	child.stderr.on("data", (chunk: Buffer) => {
		output += chunk.toString();
	});

	const exitPromise = new Promise<{
		code: number | null;
		signal: NodeJS.Signals | null;
	}>((resolve, reject) => {
		child.once("error", reject);
		child.once("exit", (code, signal) => {
			exited = true;
			resolve({ code, signal });
		});
	});

	try {
		await waitForHealth(baseUrl, () => !exited);

		for (const route of [
			"/",
			"/signin",
			"/exercises",
			"/api/health",
			"/api/auth/get-session",
		]) {
			const response = await fetch(`${baseUrl}${route}`);
			if (!response.ok) {
				throw new Error(
					`Cycle ${cycle}: GET ${route} returned ${response.status}\n${output}`,
				);
			}
			await response.text();
		}

		const startedShutdownAt = Date.now();
		child.kill("SIGTERM");

		const result = await Promise.race([
			exitPromise,
			sleep(SHUTDOWN_TIMEOUT_MS).then(() => null),
		]);

		if (!result) {
			child.kill("SIGKILL");
			throw new Error(
				`Cycle ${cycle}: server did not exit within ${SHUTDOWN_TIMEOUT_MS}ms after SIGTERM\n${output}`,
			);
		}

		const elapsedMs = Date.now() - startedShutdownAt;
		if (result.code !== 0 || result.signal !== null) {
			throw new Error(
				`Cycle ${cycle}: expected clean exit code 0 after SIGTERM, got code=${String(result.code)} signal=${String(result.signal)}\n${output}`,
			);
		}
		console.log(
			`Shutdown cycle ${cycle} passed cleanly in ${elapsedMs}ms (exit code 0).`,
		);
	} finally {
		if (!exited) {
			child.kill("SIGKILL");
		}
	}
}

async function main(): Promise<void> {
	if (!fs.existsSync(SERVER_ENTRY)) {
		throw new Error(
			`Server bundle not found at ${SERVER_ENTRY}. Run "bun run build:openfit" first.`,
		);
	}

	const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "openfit-shutdown-"));
	const dbPath = path.join(tmpDir, "openfit.db");

	try {
		const migrateEnv = buildProductionEnv(0, dbPath);
		await runCommand("bun", ["run", "db/migrate.ts"], migrateEnv);

		await runShutdownCycle(dbPath, 1);
		await runShutdownCycle(dbPath, 2);
	} finally {
		fs.rmSync(tmpDir, { recursive: true, force: true });
	}
}

await main();
