import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InstanceConfigError } from "@/lib/config-source";

const mocks = vi.hoisted(() => ({ dataDir: "" }));
vi.mock("@/lib/config", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/config")>()),
	getInstanceConfig: () => ({ dataDir: mocks.dataDir }),
}));

import { abortStartup, validateStartup } from "./startup";

describe("validateStartup", () => {
	afterEach(() => vi.restoreAllMocks());

	it("passes with a writable data directory", () => {
		const root = mkdtempSync(join(tmpdir(), "openfit-startup-"));
		mocks.dataDir = join(root, "data");
		try {
			expect(() =>
				validateStartup({ legacyDataDir: join(root, "legacy") }),
			).not.toThrow();
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});

	it("throws the data directory issues as a configuration error", () => {
		mocks.dataDir = "/dev/null/data";
		expect(() => validateStartup({ legacyDataDir: "/nonexistent" })).toThrow(
			InstanceConfigError,
		);
	});

	it("prints the fail-closed message and exits with status 1", () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		const exit = vi.spyOn(process, "exit").mockImplementation((() => {
			throw new Error("exited");
		}) as never);
		expect(() =>
			abortStartup(new Error("Invalid OpenFit configuration:\n- A: b")),
		).toThrow("exited");
		expect(error).toHaveBeenCalledWith(
			"[openfit] Startup aborted (fail-closed):\nInvalid OpenFit configuration:\n- A: b",
		);
		expect(exit).toHaveBeenCalledWith(1);
		expect(() => abortStartup("plain")).toThrow("exited");
		expect(error).toHaveBeenLastCalledWith(
			"[openfit] Startup aborted (fail-closed):\nplain",
		);
	});
});
