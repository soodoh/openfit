export type FailureReason =
	| "notFound"
	| "notOwner"
	| "invalid"
	/** The request clashes with what is already stored. */
	| "conflict"
	/** The database has no repetition or weight units to give a new set. */
	| "noUnits";

/** An expected failure. Thrown inside a transaction, it also rolls back. */
export class ExpectedFailure extends Error {
	readonly reason: FailureReason;

	constructor(reason: FailureReason, message: string) {
		super(message);
		this.name = "ExpectedFailure";
		this.reason = reason;
	}
}

/** The row, unless it doesn't exist or belongs to another user. */
export function requireOwned<T extends { userId: string }>(
	row: T | null | undefined,
	userId: string,
	notFoundMessage: string,
): T {
	if (!row) {
		throw new ExpectedFailure("notFound", notFoundMessage);
	}
	if (row.userId !== userId) {
		throw new ExpectedFailure("notOwner", "Unauthorized");
	}
	return row;
}
