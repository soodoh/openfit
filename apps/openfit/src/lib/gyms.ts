import { asc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { runTransaction, type Transaction } from "@/db/transaction";
import { serializeGym } from "@/lib/api-serializers";
import type { GymDto } from "@/lib/api-types";
import { ExpectedFailure, requireOwned } from "@/lib/expected-failure";
import type { CreateGymInput, UpdateGymInput } from "@/lib/request-schemas";

/**
 * The rules for a gym and its equipment. Operations check ownership, then
 * commit everything or change nothing. They return what they saved, loaded
 * after commit, and throw `ExpectedFailure` for expected failures.
 */

const GYM_NOT_FOUND = "Gym not found";

function requireGymOwner(tx: Transaction, userId: string, id: string): void {
	requireOwned(
		tx.query.gyms.findFirst({ where: eq(schema.gyms.id, id) }).sync(),
		userId,
		GYM_NOT_FOUND,
	);
}

/**
 * Leaves a gym with exactly `equipmentIds`, in the given order. Repeats are
 * kept. Equipment can be deleted while a gym form is open, so an unknown id is
 * an expected failure.
 */
function replaceEquipment(
	tx: Transaction,
	gymId: string,
	equipmentIds: string[],
): void {
	tx.delete(schema.gymEquipment)
		.where(eq(schema.gymEquipment.gymId, gymId))
		.run();
	for (const equipmentId of equipmentIds) {
		const known = tx.query.equipment
			.findFirst({ where: eq(schema.equipment.id, equipmentId) })
			.sync();
		if (!known) {
			throw new ExpectedFailure("invalid", "Some equipment no longer exists");
		}
		tx.insert(schema.gymEquipment)
			.values({ id: nanoid(), gymId, equipmentId })
			.run();
	}
}

/** The user's own gyms, by name. */
export async function listGyms(userId: string): Promise<GymDto[]> {
	const gyms = await db.query.gyms.findMany({
		where: eq(schema.gyms.userId, userId),
		orderBy: asc(schema.gyms.name),
		with: { equipment: true },
	});
	return gyms.map(serializeGym);
}

export async function getGym(userId: string, id: string): Promise<GymDto> {
	const gym = await db.query.gyms.findFirst({
		where: eq(schema.gyms.id, id),
		with: { equipment: true },
	});
	return serializeGym(requireOwned(gym, userId, GYM_NOT_FOUND));
}

export async function createGym(
	userId: string,
	{ name, equipmentIds = [] }: CreateGymInput,
): Promise<GymDto> {
	const id = nanoid();
	runTransaction((tx) => {
		tx.insert(schema.gyms).values({ id, userId, name }).run();
		replaceEquipment(tx, id, equipmentIds);
	});
	return getGym(userId, id);
}

/**
 * Changes the given fields. `equipmentIds` replaces all of the gym's
 * equipment, and an empty list clears it.
 */
export async function updateGym(
	userId: string,
	id: string,
	{ name, equipmentIds }: UpdateGymInput,
): Promise<GymDto> {
	runTransaction((tx) => {
		requireGymOwner(tx, userId, id);
		// Drizzle leaves out fields that are undefined.
		tx.update(schema.gyms)
			.set({ name, updatedAt: new Date() })
			.where(eq(schema.gyms.id, id))
			.run();
		if (equipmentIds) {
			replaceEquipment(tx, id, equipmentIds);
		}
	});
	return getGym(userId, id);
}

/**
 * Deletes a gym; its equipment list goes with it, and a profile that has it as
 * the default gym is left without one.
 */
export function deleteGym(userId: string, id: string): void {
	runTransaction((tx) => {
		requireGymOwner(tx, userId, id);
		tx.delete(schema.gyms).where(eq(schema.gyms.id, id)).run();
	});
}
