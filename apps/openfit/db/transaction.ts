import type { SQLiteSession } from "drizzle-orm/sqlite-core";
import { db } from "./index";

/** What a `runTransaction` callback receives; steps that write take this. */
export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Drizzle leaves these out of its types, but every SQLite transaction has them. */
type TransactionInternals = {
	constructor: new (
		resultKind: "sync",
		dialect: unknown,
		session: Session,
		schema: unknown,
	) => Transaction;
	dialect: unknown;
	session: Session;
	schema: unknown;
};
// biome-ignore lint/suspicious/noExplicitAny: only `prepareQuery` is used, whatever the schema
type Session = SQLiteSession<"sync", void, any, any>;

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
	return typeof (value as PromiseLike<unknown> | null)?.then === "function";
}

/**
 * The same transaction, except that it refuses queries once `isOpen` is false.
 * An async callback keeps running after its transaction has ended, and the app
 * has one shared connection, so its remaining writes would otherwise be saved.
 */
function closeable(tx: Transaction, isOpen: () => boolean): Transaction {
	const internals = tx as unknown as TransactionInternals;
	const { session } = internals;
	const guarded: Session = Object.create(session, {
		prepareQuery: {
			value: (...args: Parameters<Session["prepareQuery"]>) => {
				const query = session.prepareQuery(...args);
				for (const method of ["run", "all", "get", "values"] as const) {
					const execute = query[method].bind(query);
					query[method] = (placeholders) => {
						if (!isOpen()) {
							throw new Error("This database transaction has already ended.");
						}
						return execute(placeholders);
					};
				}
				return query;
			},
		},
	});
	return new internals.constructor(
		"sync",
		internals.dialect,
		guarded,
		internals.schema,
	);
}

/**
 * Runs `callback` in a database transaction and returns its result. If it
 * throws, every write it made is rolled back.
 *
 * The callback must be synchronous. The Bun SQLite driver commits as soon as
 * the callback returns, which for an async one is at its first `await`. End
 * each query with `.run()`, `.all()`, `.get()` or, for `tx.query`, `.sync()`;
 * a query without one of these never runs. Load response data after commit.
 */
export function runTransaction<T>(
	callback: (tx: Transaction) => T extends PromiseLike<unknown> ? never : T,
): T {
	let open = true;
	try {
		// biome-ignore lint/plugin/no-unsafe-transaction: the one direct call; runTransaction wraps it to enforce a synchronous callback
		return db.transaction((tx) => {
			const result: T = callback(closeable(tx, () => open));
			if (isPromiseLike(result)) {
				// Whatever the callback does next, the error below reports the misuse.
				// Leave a Drizzle query alone: handling its rejection would run it.
				if (result instanceof Promise) {
					result.catch(() => {});
				}
				throw new Error(
					"A database transaction callback must be synchronous, but it returned a promise. The transaction was rolled back.",
				);
			}
			return result;
		});
	} finally {
		open = false;
	}
}
