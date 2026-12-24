import { describe, expect, it } from "vitest";
import { createPluginSandbox } from "./lint-sandbox";

const diagnose = createPluginSandbox("sample.test.ts");
const reported = (...lines: string[]) => diagnose(...lines).map((d) => d.line);

describe("Drizzle mock lint rule", () => {
	it("reports a mock of drizzle-orm or the schema", () => {
		const mocks = [
			'vi.mock("drizzle-orm", () => ({ eq }));',
			'vi.mock("@/db/schema", () => ({ schema }));',
		];

		expect(reported(...mocks)).toEqual(mocks);
	});

	it("points to the migrated test database", () => {
		const [diagnostic] = diagnose('vi.mock("drizzle-orm", () => ({}));');

		expect(diagnostic.message).toContain("createTestDatabase()");
	});

	it("reports the other ways to replace those modules", () => {
		const mocks = [
			'vi.mock("drizzle-orm");',
			'vi.doMock("@/db/schema", () => ({ schema }));',
			'vi.mock(import("drizzle-orm"), () => ({ eq }));',
			'vi.mock("drizzle-orm/sqlite-core", () => ({ sqliteTable }));',
			'vi.mock("@/db/schema/workouts", () => ({ workoutSets }));',
			'vi.mock<typeof import("drizzle-orm")>("drizzle-orm", () => ({ eq }));',
			'vi.doMock<Partial<typeof import("@/db/schema")>>("@/db/schema");',
		];

		expect(reported(...mocks)).toEqual(mocks);
	});

	it("reports a mock whose factory spans several lines", () => {
		expect(
			reported('vi.mock("@/db/schema", () => ({', "	schema,", "}));"),
		).toEqual(['vi.mock("@/db/schema", () => ({']);
	});

	it("accepts a mock of the database client, which SQLite tests need", () => {
		expect(
			reported(
				'vi.mock("@/db", () => ({ db: database.db }));',
				'vi.mock("@/lib/auth", () => ({ auth }));',
				'vi.mock("@/db/schema-helpers", () => ({}));',
				'vi.mock<typeof import("drizzle-orm")>("@/db", () => ({ db }));',
			),
		).toEqual([]);
	});
});
