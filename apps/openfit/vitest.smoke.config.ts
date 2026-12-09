import { defineConfig } from "vitest/config";

// The container contract smoke test (scripts/container-smoke/). Needs Docker.
export default defineConfig({
	test: {
		include: ["scripts/container-smoke/**/*.smoke.ts"],
		environment: "node",
		fileParallelism: false,
		testTimeout: 300_000,
		hookTimeout: 900_000,
	},
});
