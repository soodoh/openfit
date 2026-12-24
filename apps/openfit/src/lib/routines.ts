import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "@/db";
import { schema } from "@/db/schema";
import type { RoutineDay as RoutineDayRow } from "@/db/schema/routines";
import { runTransaction, type Transaction } from "@/db/transaction";
import { serializeRoutine } from "@/lib/api-serializers";
import type { RoutineDto } from "@/lib/api-types";
import {
	type CreateRoutineDayInput,
	type RoutineDay,
	type RoutineDayDetail,
	serializeRoutineDay,
	type UpdateRoutineDayInput,
} from "@/lib/contracts/routine-day";
import {
	getRoutineDaysWithWeekdays,
	getRoutineDayWithData,
} from "@/lib/data-loaders";
import { requireOwned } from "@/lib/expected-failure";
import type {
	CreateRoutineInput,
	UpdateRoutineInput,
} from "@/lib/request-schemas";

/**
 * The rules for a routine, its days and their weekday schedule. The set groups
 * and sets of a day belong to `workout-plan.ts`.
 *
 * - **Steps** take the current transaction and are synchronous, so an operation
 *   here or in another module can combine several in one `runTransaction`. The
 *   insert steps trust their caller to have checked ownership.
 * - **Operations** check ownership, then commit everything or change nothing.
 *   They return what they saved, loaded after commit, and throw
 *   `ExpectedFailure` for expected failures.
 */

const ROUTINE_NOT_FOUND = "Routine not found";
const ROUTINE_DAY_NOT_FOUND = "Routine day not found";

function requireRoutineOwner(
	tx: Transaction,
	userId: string,
	id: string,
): void {
	requireOwned(
		tx.query.routines.findFirst({ where: eq(schema.routines.id, id) }).sync(),
		userId,
		ROUTINE_NOT_FOUND,
	);
}

/** Step: the routine day, which must exist and belong to `userId`. */
export function requireOwnedRoutineDay(
	tx: Transaction,
	userId: string,
	id: string,
	notFoundMessage = ROUTINE_DAY_NOT_FOUND,
): RoutineDayRow {
	return requireOwned(
		tx.query.routineDays
			.findFirst({ where: eq(schema.routineDays.id, id) })
			.sync(),
		userId,
		notFoundMessage,
	);
}

/** Step: adds a routine without any days and returns its id. */
export function insertRoutine(
	tx: Transaction,
	userId: string,
	{ name, description }: { name: string; description?: string | null },
): string {
	const id = nanoid();
	tx.insert(schema.routines).values({ id, userId, name, description }).run();
	return id;
}

/** Step: schedules a day that has no weekdays yet, dropping repeats. */
function insertSchedule(
	tx: Transaction,
	routineDayId: string,
	weekdays: number[],
): void {
	for (const weekday of new Set(weekdays)) {
		tx.insert(schema.routineDayWeekdays)
			.values({ id: nanoid(), routineDayId, weekday })
			.run();
	}
}

/** Step: leaves a day scheduled on exactly `weekdays`, dropping repeats. */
function replaceSchedule(
	tx: Transaction,
	routineDayId: string,
	weekdays: number[],
): void {
	tx.delete(schema.routineDayWeekdays)
		.where(eq(schema.routineDayWeekdays.routineDayId, routineDayId))
		.run();
	insertSchedule(tx, routineDayId, weekdays);
}

/**
 * Step: adds a day without any sets to a routine and returns its id. A weekday
 * given more than once is saved once.
 */
export function insertRoutineDay(
	tx: Transaction,
	userId: string,
	{
		routineId,
		description,
		weekdays = [],
	}: { routineId: string; description: string; weekdays?: number[] },
): string {
	const id = nanoid();
	tx.insert(schema.routineDays)
		.values({ id, routineId, userId, description })
		.run();
	insertSchedule(tx, id, weekdays);
	return id;
}

/** Operation: a routine with its days and their schedules. */
export async function getRoutine(
	userId: string,
	id: string,
): Promise<RoutineDto> {
	const routine = requireOwned(
		await db.query.routines.findFirst({ where: eq(schema.routines.id, id) }),
		userId,
		ROUTINE_NOT_FOUND,
	);
	return serializeRoutine({
		...routine,
		routineDays: await getRoutineDaysWithWeekdays(id),
	});
}

/** Operation: adds a routine without any days. A blank description is none. */
export async function createRoutine(
	userId: string,
	{ name, description }: CreateRoutineInput,
): Promise<RoutineDto> {
	const id = runTransaction((tx) =>
		insertRoutine(tx, userId, {
			name,
			description: description?.trim() || null,
		}),
	);
	return getRoutine(userId, id);
}

/** Operation: changes the given fields. A blank description clears it. */
export async function updateRoutine(
	userId: string,
	id: string,
	{ name, description }: UpdateRoutineInput,
): Promise<RoutineDto> {
	runTransaction((tx) => {
		requireRoutineOwner(tx, userId, id);
		// Drizzle leaves out fields that are undefined.
		tx.update(schema.routines)
			.set({
				name,
				description:
					description === undefined ? undefined : description.trim() || null,
				updatedAt: new Date(),
			})
			.where(eq(schema.routines.id, id))
			.run();
	});
	return getRoutine(userId, id);
}

/**
 * Operation: deletes a routine; its days, their schedules and their plans go
 * with it. Sessions started from a day stay, no longer linked to it.
 */
export function deleteRoutine(userId: string, id: string): void {
	runTransaction((tx) => {
		requireRoutineOwner(tx, userId, id);
		tx.delete(schema.routines).where(eq(schema.routines.id, id)).run();
	});
}

/** Operation: a routine day with its routine, schedule and full plan. */
export async function getRoutineDay(
	userId: string,
	id: string,
): Promise<RoutineDayDetail> {
	return requireOwned(
		await getRoutineDayWithData(id),
		userId,
		ROUTINE_DAY_NOT_FOUND,
	);
}

/** A saved routine day with its routine and schedule, without its plan. */
async function loadRoutineDay(userId: string, id: string): Promise<RoutineDay> {
	const day = await db.query.routineDays.findFirst({
		where: eq(schema.routineDays.id, id),
		with: { routine: true, weekdays: true },
	});
	return serializeRoutineDay(requireOwned(day, userId, ROUTINE_DAY_NOT_FOUND));
}

/** Operation: adds a day with its schedule to a routine. */
export async function createRoutineDay(
	userId: string,
	input: CreateRoutineDayInput,
): Promise<RoutineDay> {
	const id = runTransaction((tx) => {
		requireRoutineOwner(tx, userId, input.routineId);
		return insertRoutineDay(tx, userId, input);
	});
	return loadRoutineDay(userId, id);
}

/**
 * Operation: changes the given fields. `weekdays` replaces the whole schedule,
 * and an empty list clears it. Of two overlapping updates, the last to commit
 * decides the schedule; they never mix.
 */
export async function updateRoutineDay(
	userId: string,
	id: string,
	{ description, weekdays }: UpdateRoutineDayInput,
): Promise<RoutineDay> {
	runTransaction((tx) => {
		requireOwnedRoutineDay(tx, userId, id);
		// Drizzle leaves out fields that are undefined.
		tx.update(schema.routineDays)
			.set({ description, updatedAt: new Date() })
			.where(eq(schema.routineDays.id, id))
			.run();
		if (weekdays) {
			replaceSchedule(tx, id, weekdays);
		}
	});
	return loadRoutineDay(userId, id);
}

/**
 * Operation: deletes a routine day; its schedule and plan go with it. Sessions
 * started from it stay, no longer linked to it.
 */
export function deleteRoutineDay(userId: string, id: string): void {
	runTransaction((tx) => {
		requireOwnedRoutineDay(tx, userId, id);
		tx.delete(schema.routineDays).where(eq(schema.routineDays.id, id)).run();
	});
}
