import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import poses from "../../illustrations/poses.json";
import records from "../../illustrations/records.json";

const IMAGES = join(import.meta.dirname, "../../public/catalog-images");
const illustrated = readdirSync(IMAGES, { withFileTypes: true })
	.filter((entry) => entry.isDirectory())
	.map(({ name }) => name)
	.sort();

describe("illustration records", () => {
	it("has a record for every committed illustration, and no others", () => {
		expect(Object.keys(records).sort()).toEqual(illustrated);
	});

	it.each(Object.entries(records))(
		"%s has a pose, its images and an approval",
		(key, record) => {
			const pose = poses.find(({ catalogKey }) => catalogKey === key);

			expect(pose).toBeDefined();
			expect(existsSync(join(IMAGES, key, "2.webp"))).toBe(Boolean(pose?.end));
			expect(record.promptVersions).toHaveLength(pose?.end ? 2 : 1);
			expect(record.approval).toMatch(
				/^https:\/\/github\.com\/soodoh\/openfit\/issues\/551#/,
			);
		},
	);

	it("lists each exercise's pose once", () => {
		const keys = poses.map(({ catalogKey }) => catalogKey);

		expect(new Set(keys).size).toBe(keys.length);
	});
});
