import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addProfile, seedReferenceData } from "@/test/workout-seed";

const fixture = vi.hoisted(() => ({
	database: undefined as import("@/test/test-db").TestDatabase | undefined,
}));

vi.mock("@/db", async () => {
	const { createTestDatabase } = await import("@/test/test-db");
	// Commit when a callback returns, as production does, so that rollback tests are real.
	fixture.database = await createTestDatabase({
		emulateAsyncTransactions: false,
	});
	return { db: fixture.database.db };
});

import { schema } from "@/db/schema";
import { createGym, deleteGym, getGym, listGyms, updateGym } from "./gyms";

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

/** Every row a gym operation can change. */
function savedRows() {
	const { db } = database();
	return {
		gyms: db.select().from(schema.gyms).all(),
		equipment: db.select().from(schema.gymEquipment).all(),
		profiles: db.select().from(schema.userProfiles).all(),
	};
}

/** Runs `check` while adding the cable machine to a gym fails. */
async function whileCableFails(check: () => Promise<void>) {
	const { sqlite } = database();
	sqlite.exec(
		"create temp trigger fail_cable before insert on gym_equipment when new.equipment_id = 'cable' begin select raise(abort, 'boom'); end",
	);
	try {
		await check();
	} finally {
		sqlite.exec("drop trigger fail_cable");
	}
}

const SEEDED = new Date("2026-04-01T00:00:00.000Z");

/** What the seeded `home` gym reads as. */
const HOME = {
	id: "home",
	userId: "user_1",
	name: "Home Gym",
	createdAt: SEEDED.toISOString(),
	updatedAt: SEEDED.toISOString(),
	equipmentIds: ["dumbbell", "barbell"],
};

beforeEach(async () => {
	const { db, reset } = database();
	reset();
	await seedReferenceData(db);
	await db
		.insert(schema.equipment)
		.values(["barbell", "dumbbell", "cable"].map((id) => ({ id, name: id })));
	await db.insert(schema.gyms).values(
		[
			{ id: "home", userId: "user_1", name: "Home Gym" },
			{ id: "garage", userId: "user_1", name: "Garage" },
			{ id: "theirs", userId: "user_2", name: "Their Gym" },
		].map((gym) => ({ ...gym, createdAt: SEEDED, updatedAt: SEEDED })),
	);
	await db.insert(schema.gymEquipment).values(
		[
			{ gymId: "home", equipmentId: "dumbbell" },
			{ gymId: "home", equipmentId: "barbell" },
			{ gymId: "theirs", equipmentId: "cable" },
		].map((row) => ({ ...row, id: `${row.gymId}_${row.equipmentId}` })),
	);
});

afterAll(() => database().close());

describe("listing gyms", () => {
	it("returns only the user's own, by name, with their equipment", async () => {
		await expect(listGyms("user_1")).resolves.toEqual([
			{ ...HOME, id: "garage", name: "Garage", equipmentIds: [] },
			HOME,
		]);
	});
});

describe("creating a gym", () => {
	it.each([
		{ given: ["cable", "barbell"], saved: ["cable", "barbell"] },
		{
			given: ["cable", "barbell", "cable"],
			saved: ["cable", "barbell", "cable"],
		},
		{ given: [], saved: [] },
		{ given: undefined, saved: [] },
	])("saves equipment $saved for $given", async ({ given, saved }) => {
		const created = await createGym("user_1", {
			name: "Work Gym",
			equipmentIds: given,
		});

		expect(created).toMatchObject({
			userId: "user_1",
			name: "Work Gym",
			equipmentIds: saved,
		});
		await expect(getGym("user_1", created.id)).resolves.toEqual(created);
	});
});

describe("updating a gym", () => {
	it.each([
		{
			change: "only the name",
			input: { name: "Basement" },
			saved: { name: "Basement", equipmentIds: ["dumbbell", "barbell"] },
		},
		{
			change: "only the equipment",
			input: { equipmentIds: ["cable", "dumbbell"] },
			saved: { name: "Home Gym", equipmentIds: ["cable", "dumbbell"] },
		},
		{
			change: "the equipment to none",
			input: { equipmentIds: [] },
			saved: { name: "Home Gym", equipmentIds: [] },
		},
	])("changes $change", async ({ input, saved }) => {
		const others = () => ({
			gyms: savedRows().gyms.filter(({ id }) => id !== "home"),
			equipment: savedRows().equipment.filter(({ gymId }) => gymId !== "home"),
		});
		const before = others();

		const updated = await updateGym("user_1", "home", input);

		expect(updated).toEqual({
			...HOME,
			...saved,
			updatedAt: expect.any(String),
		});
		expect(updated.updatedAt).not.toBe(SEEDED.toISOString());
		await expect(getGym("user_1", "home")).resolves.toEqual(updated);
		expect(others()).toEqual(before);
	});

	it("reports a gym deleted before the response is loaded as not found", async () => {
		const update = updateGym("user_1", "home", { name: "Basement" });
		deleteGym("user_1", "home");

		await expect(update).rejects.toMatchObject({
			reason: "notFound",
			message: "Gym not found",
		});
	});
});

describe("a save that fails partway changes nothing", () => {
	const saves = [
		{
			name: "createGym",
			save: (equipmentIds: string[]) =>
				createGym("user_1", { name: "Work Gym", equipmentIds }),
		},
		{
			name: "updateGym",
			save: (equipmentIds: string[]) =>
				updateGym("user_1", "home", { name: "Basement", equipmentIds }),
		},
	];

	it.each(saves)(
		"when $name is given equipment that no longer exists",
		async ({ save }) => {
			const before = savedRows();

			await expect(save(["barbell", "deleted"])).rejects.toMatchObject({
				reason: "invalid",
				message: "Some equipment no longer exists",
			});

			expect(savedRows()).toEqual(before);
		},
	);

	it.each(saves)(
		"when the database fails between $name's equipment",
		async ({ save }) => {
			const before = savedRows();

			await whileCableFails(async () => {
				await expect(save(["barbell", "cable"])).rejects.toThrow("boom");
			});

			expect(savedRows()).toEqual(before);
		},
	);
});

describe("deleting a gym", () => {
	it("removes its equipment and clears it as a profile's default gym", async () => {
		const { db } = database();
		await addProfile(db, "user_1", null);
		await db.update(schema.userProfiles).set({ defaultGymId: "home" });

		deleteGym("user_1", "home");

		const saved = savedRows();
		expect(saved.gyms.map(({ id }) => id)).toEqual(["garage", "theirs"]);
		expect(saved.equipment).toMatchObject([{ gymId: "theirs" }]);
		expect(saved.profiles).toMatchObject([
			{ userId: "user_1", defaultGymId: null },
		]);
	});
});

describe("ownership", () => {
	const operations = [
		{ name: "getGym", run: getGym },
		{
			name: "updateGym",
			run: (userId: string, id: string) =>
				updateGym(userId, id, { name: "Changed", equipmentIds: ["barbell"] }),
		},
		{ name: "deleteGym", run: deleteGym },
	];
	const cases = operations.flatMap((operation) => [
		{
			...operation,
			row: "a missing gym",
			id: "missing",
			failure: { reason: "notFound", message: "Gym not found" },
		},
		{
			...operation,
			row: "another user's gym",
			id: "theirs",
			failure: { reason: "notOwner", message: "Unauthorized" },
		},
	]);

	it.each(cases)(
		"$name rejects $row and changes nothing",
		async ({ run, id, failure }) => {
			const before = savedRows();

			await expect((async () => run("user_1", id))()).rejects.toMatchObject(
				failure,
			);

			expect(savedRows()).toEqual(before);
		},
	);
});
