import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkDataDir } from "./data-dir";

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "openfit-data-dir-"));
});
afterEach(() => {
	chmodSync(root, 0o700);
	for (const name of ["readonly"]) {
		try {
			chmodSync(join(root, name), 0o700);
		} catch {}
	}
	rmSync(root, { recursive: true, force: true });
});

describe("checkDataDir", () => {
	it("accepts and creates a writable directory", () => {
		const dataDir = join(root, "data", "nested");
		expect(
			checkDataDir(dataDir, { legacyDataDir: join(root, "legacy") }),
		).toEqual([]);
	});

	it.skipIf(process.getuid?.() === 0)(
		"refuses a directory the runtime cannot write, with the ownership fix",
		() => {
			const dataDir = join(root, "readonly");
			mkdirSync(dataDir, { mode: 0o500 });
			const [issue] = checkDataDir(dataDir, {
				legacyDataDir: join(root, "legacy"),
				uid: 1000,
			});
			expect(issue?.variable).toBe("OPENFIT_DATA_DIR");
			expect(issue?.message).toContain(
				`Data directory "${dataDir}" is not writable by UID 1000.`,
			);
			expect(issue?.message).toContain(
				`docker run --rm -v <volume>:${dataDir} alpine chown -R 1000:1000 ${dataDir}`,
			);
		},
	);

	it("names the runtime generically when the UID is unknown", () => {
		const dataDir = join(root, "file-not-dir");
		writeFileSync(dataDir, "");
		const original = process.getuid;
		Object.defineProperty(process, "getuid", {
			value: undefined,
			configurable: true,
		});
		try {
			expect(
				checkDataDir(dataDir, { legacyDataDir: join(root, "legacy") })[0]
					?.message,
			).toContain("not writable by the OpenFit process");
		} finally {
			Object.defineProperty(process, "getuid", {
				value: original,
				configurable: true,
			});
		}
	});

	it("refuses to start on an empty data directory while the old layout holds a database", () => {
		const legacyDataDir = join(root, "legacy");
		mkdirSync(legacyDataDir);
		writeFileSync(join(legacyDataDir, "openfit.db"), "");
		const dataDir = join(root, "data");
		const [issue, ...rest] = checkDataDir(dataDir, { legacyDataDir });
		expect(rest).toEqual([]);
		expect(issue?.message).toContain(
			`Found a database at ${join(legacyDataDir, "openfit.db")}`,
		);
		expect(issue?.message).toContain(
			`Change the volume mount from ${legacyDataDir} to ${dataDir}`,
		);
	});

	it("ignores the old layout once the data directory has a database", () => {
		const legacyDataDir = join(root, "legacy");
		const dataDir = join(root, "data");
		mkdirSync(legacyDataDir);
		mkdirSync(dataDir);
		writeFileSync(join(legacyDataDir, "openfit.db"), "");
		writeFileSync(join(dataDir, "openfit.db"), "");
		expect(checkDataDir(dataDir, { legacyDataDir })).toEqual([]);
	});
});
