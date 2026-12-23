import { asc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { schema } from "@/db/schema";
import type { WorkoutSession } from "@/db/schema/workouts";
import { runTransaction, type Transaction } from "@/db/transaction";
import { getSessionWithData } from "@/lib/data-loaders";
import type {
	CreateSessionInput,
	FinishSessionInput,
	UpdateSessionInput,
} from "@/lib/request-schemas";

/**
 * The rules for a workout's set groups and sets, for sessions and routine days.
 *
 * - **Steps** take the current transaction and are synchronous, so an operation
 *   can combine several in one `runTransaction`. They trust their caller to
 *   have checked who owns the workout.
 * - **Operations** check ownership, then commit or change nothing. Those that
 *   leave a workout behind return it in full, loaded after commit. They throw
 *   `WorkoutPlanError` for expected failures.
 */

/** What a workout's set groups belong to. */
export type WorkoutOwner = { type: "session" | "routineDay"; id: string };

export type WorkoutPlanFailure = "notFound" | "notOwner" | "invalid";

/** An expected failure. Thrown inside a transaction, it also rolls back. */
export class WorkoutPlanError extends Error {
	readonly reason: WorkoutPlanFailure;

	constructor(reason: WorkoutPlanFailure, message: string) {
		super(message);
		this.name = "WorkoutPlanError";
		this.reason = reason;
	}
}

function requireOwned<T extends { userId: string }>(
	row: T | undefined,
	userId: string,
	notFoundMessage: string,
): T {
	if (!row) {
		throw new WorkoutPlanError("notFound", notFoundMessage);
	}
	if (row.userId !== userId) {
		throw new WorkoutPlanError("notOwner", "Unauthorized");
	}
	return row;
}

function requireOwnedSession(tx: Transaction, userId: string, id: string) {
	return requireOwned(
		tx.query.workoutSessions
			.findFirst({ where: eq(schema.workoutSessions.id, id) })
			.sync(),
		userId,
		"Session not found",
	);
}

function requireOwnedRoutineDay(tx: Transaction, userId: string, id: string) {
	return requireOwned(
		tx.query.routineDays
			.findFirst({ where: eq(schema.routineDays.id, id) })
			.sync(),
		userId,
		"Template not found",
	);
}

const OWNER_COLUMN = {
	session: "sessionId",
	routineDay: "routineDayId",
} as const;

/**
 * Step: copies every set group and set of `from` to `to`, which must have none
 * yet. Copies belong to `userId`, start as not completed, and are numbered from
 * 0 without gaps in the source's order.
 */
export function copyPlan(
	tx: Transaction,
	{
		userId,
		from,
		to,
	}: { userId: string; from: WorkoutOwner; to: WorkoutOwner },
): void {
	const { workoutSetGroups, workoutSets } = schema;
	const groups = tx
		.select({
			id: workoutSetGroups.id,
			type: workoutSetGroups.type,
			comment: workoutSetGroups.comment,
		})
		.from(workoutSetGroups)
		.where(eq(workoutSetGroups[OWNER_COLUMN[from.type]], from.id))
		.orderBy(asc(workoutSetGroups.order))
		.all();

	for (const [
		groupOrder,
		{ id: sourceGroupId, ...group },
	] of groups.entries()) {
		const setGroupId = nanoid();
		tx.insert(workoutSetGroups)
			.values({
				...group,
				id: setGroupId,
				userId,
				[OWNER_COLUMN[to.type]]: to.id,
				order: groupOrder,
			})
			.run();

		const sets = tx
			.select({
				exerciseId: workoutSets.exerciseId,
				type: workoutSets.type,
				reps: workoutSets.reps,
				repetitionUnitId: workoutSets.repetitionUnitId,
				weight: workoutSets.weight,
				weightUnitId: workoutSets.weightUnitId,
				restTime: workoutSets.restTime,
				rpe: workoutSets.rpe,
			})
			.from(workoutSets)
			.where(eq(workoutSets.setGroupId, sourceGroupId))
			.orderBy(asc(workoutSets.order))
			.all();
		for (const [order, set] of sets.entries()) {
			tx.insert(workoutSets)
				.values({
					...set,
					id: nanoid(),
					userId,
					setGroupId,
					order,
					completed: false,
				})
				.run();
		}
	}
}

/**
 * Operation: starts a session, copying the plan of the routine day
 * `input.templateId` when there is one. The session's name falls back to that
 * routine day's description.
 */
export async function createSession(userId: string, input: CreateSessionInput) {
	const id = nanoid();
	runTransaction((tx) => {
		const template = input.templateId
			? requireOwnedRoutineDay(tx, userId, input.templateId)
			: null;
		const name = (input.name ?? template?.description ?? "").trim();
		if (!name) {
			throw new WorkoutPlanError(
				"invalid",
				"Name is required when no template is provided",
			);
		}
		tx.insert(schema.workoutSessions)
			.values({
				id,
				userId,
				name,
				notes: input.notes?.trim(),
				startTime: input.startTime ? new Date(input.startTime) : new Date(),
				endTime: input.endTime ? new Date(input.endTime) : null,
				impression: input.impression,
				templateId: template?.id,
			})
			.run();
		if (template) {
			copyPlan(tx, {
				userId,
				from: { type: "routineDay", id: template.id },
				to: { type: "session", id },
			});
		}
	});
	return getSessionWithData(id);
}

/** Operation: changes the given fields. An `endTime` of 0 reopens the session. */
export async function updateSession(
	userId: string,
	id: string,
	{ name, notes, impression, startTime, endTime }: UpdateSessionInput,
) {
	runTransaction((tx) => {
		requireOwnedSession(tx, userId, id);
		// Drizzle leaves out fields that are undefined.
		tx.update(schema.workoutSessions)
			.set({
				name: name?.trim(),
				notes: notes?.trim(),
				impression,
				startTime: startTime === undefined ? undefined : new Date(startTime),
				endTime:
					endTime === undefined
						? undefined
						: endTime
							? new Date(endTime)
							: null,
				updatedAt: new Date(),
			})
			.where(eq(schema.workoutSessions.id, id))
			.run();
	});
	return getSessionWithData(id);
}

/** Step: replaces a routine day's plan with the session's. */
function updateRoutineDay(
	tx: Transaction,
	{ id, userId }: WorkoutSession,
	routineDayId: string,
): void {
	tx.delete(schema.workoutSetGroups)
		.where(eq(schema.workoutSetGroups.routineDayId, routineDayId))
		.run();
	copyPlan(tx, {
		userId,
		from: { type: "session", id },
		to: { type: "routineDay", id: routineDayId },
	});
	tx.update(schema.routineDays)
		.set({ updatedAt: new Date() })
		.where(eq(schema.routineDays.id, routineDayId))
		.run();
}

/** Step: creates a routine whose one day holds the session's plan. */
function createRoutineFromSession(
	tx: Transaction,
	session: WorkoutSession,
	name: string | undefined,
): void {
	const { id, userId } = session;
	const sessionName = session.name.trim();
	const routineId = nanoid();
	const routineDayId = nanoid();
	tx.insert(schema.routines)
		.values({
			id: routineId,
			userId,
			name: name?.trim() || sessionName || "Custom Routine",
		})
		.run();
	tx.insert(schema.routineDays)
		.values({
			id: routineDayId,
			routineId,
			userId,
			description: sessionName || "Day 1",
		})
		.run();
	copyPlan(tx, {
		userId,
		from: { type: "session", id },
		to: { type: "routineDay", id: routineDayId },
	});
}

/**
 * Operation: finishes a session and, when `routine` is given, updates the
 * routine day it came from or saves its plan as a new routine.
 *
 * Safe to retry: finishing a finished session saves the notes and rating again,
 * but keeps its end time and skips the routine step, which the attempt that
 * finished it already took.
 */
export async function finishSession(
	userId: string,
	id: string,
	{ endTime, notes, impression, routine }: FinishSessionInput,
) {
	runTransaction((tx) => {
		const session = requireOwnedSession(tx, userId, id);
		tx.update(schema.workoutSessions)
			.set({
				endTime: session.endTime ?? new Date(endTime),
				notes: notes.trim(),
				impression,
				updatedAt: new Date(),
			})
			.where(eq(schema.workoutSessions.id, id))
			.run();
		if (session.endTime || !routine) {
			return;
		}
		if (routine.action === "update") {
			if (!session.templateId) {
				throw new WorkoutPlanError(
					"invalid",
					"Session is not linked to a routine template",
				);
			}
			const day = requireOwnedRoutineDay(tx, userId, session.templateId);
			updateRoutineDay(tx, session, day.id);
		} else {
			createRoutineFromSession(tx, session, routine.name);
		}
	});
	return getSessionWithData(id);
}

/** Operation: deletes a session; its set groups and sets go with it. */
export function deleteSession(userId: string, id: string): void {
	runTransaction((tx) => {
		requireOwnedSession(tx, userId, id);
		tx.delete(schema.workoutSessions)
			.where(eq(schema.workoutSessions.id, id))
			.run();
	});
}
