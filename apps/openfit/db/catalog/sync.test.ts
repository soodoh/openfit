import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { database } from "@/test/db-mock";
import type { Catalog } from "./format";

vi.mock("@/db", () => import("@/test/db-mock"));

import { syncCatalog } from "./sync";

function catalog(version: string, equipment: Catalog["equipment"]): Catalog {
	return {
		version,
		equipment,
		muscleGroups: [],
		categories: [],
		repetitionUnits: [],
		weightUnits: [],
		exercises: [],
	};
}

function savedNames(): string[] {
	return database.db
		.select()
		.from(schema.equipment)
		.all()
		.map(({ name }) => name)
		.sort();
}

const sled = { key: "sled", name: "Sled" };
const cable = { key: "cable", name: "Cable" };

beforeEach(() => {
	database.reset();
	vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterAll(() => database.close());

describe("the catalog's version", () => {
	it.each([
		["1.9.0", "1.10.0"],
		["1.10.0", "1.10.0"],
		["1.10.9", "2.0.0"],
		["1.10.1", "1.10.2"],
	])("syncs after %s when it is %s", (last, next) => {
		syncCatalog(catalog(last, [sled]));

		syncCatalog(catalog(next, [sled, cable]));

		expect(savedNames()).toEqual(["Cable", "Sled"]);
		expect(console.warn).not.toHaveBeenCalled();
	});

	it.each([
		["1.10.0", "1.9.0"],
		["2.0.0", "1.10.9"],
		["1.10.2", "1.10.1"],
	])("after %s, skips the older %s with a warning", (last, older) => {
		syncCatalog(catalog(last, [sled]));

		syncCatalog(catalog(older, [cable]));

		expect(savedNames()).toEqual(["Sled"]);
		expect(console.warn).toHaveBeenCalledExactlyOnceWith(
			expect.stringMatching(
				new RegExp(
					`${older}.*older.*${last}`
						.replaceAll(".", "\\.")
						.replaceAll("\\.*", ".*"),
				),
			),
		);
	});

	it("is still the newest one after an older catalog was skipped", () => {
		syncCatalog(catalog("3.0.0", [sled]));
		syncCatalog(catalog("1.0.0", [cable]));

		syncCatalog(catalog("2.0.0", [cable]));

		expect(savedNames()).toEqual(["Sled"]);
	});
});

describe("a failed sync", () => {
	it("undoes everything, the version included, and says what went wrong", () => {
		syncCatalog(catalog("1.0.0", [sled]));

		// "Sled" is missing from this catalog, so its row keeps the name.
		expect(() =>
			syncCatalog(catalog("2.0.0", [cable, { key: "new-sled", name: "Sled" }])),
		).toThrow(
			/^Could not sync the Exercise catalog 2\.0\.0, so nothing was changed: equipment "new-sled" .*UNIQUE constraint failed: equipment\.name$/,
		);

		expect(savedNames()).toEqual(["Sled"]);
		syncCatalog(catalog("1.5.0", [sled, cable]));
		expect(console.warn).not.toHaveBeenCalled();
		expect(savedNames()).toEqual(["Cable", "Sled"]);
	});

	it("undoes the lookups when the version can't be saved", () => {
		syncCatalog(catalog("1.0.0", [sled]));
		database.sqlite.exec(
			"create trigger full before update on catalog_sync begin select raise(abort, 'disk full'); end",
		);

		try {
			expect(() =>
				syncCatalog(catalog("2.0.0", [{ ...sled, name: "Prowler" }, cable])),
			).toThrow(/nothing was changed: .*disk full/);
		} finally {
			database.sqlite.exec("drop trigger full");
		}

		expect(savedNames()).toEqual(["Sled"]);
	});

	it("rejects a catalog whose version can't be compared", () => {
		expect(() => syncCatalog(catalog("next", [sled]))).toThrow(
			/"next" is not a version/,
		);
		expect(savedNames()).toEqual([]);
	});
});
