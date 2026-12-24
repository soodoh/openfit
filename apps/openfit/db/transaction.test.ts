import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { runTransaction, type Transaction } from "@/db/transaction";
import { database } from "@/test/db-mock";

vi.mock("@/db", () => import("@/test/db-mock"));

function savedNames() {
	return database.db
		.select({ name: schema.equipment.name })
		.from(schema.equipment)
		.all()
		.map(({ name }) => name);
}

beforeEach(() => database.reset());
afterAll(() => database.close());

describe("runTransaction", () => {
	it("leaves no rows behind when the callback fails partway through", () => {
		expect(() =>
			runTransaction((tx) => {
				tx.insert(schema.equipment)
					.values({ id: "eq_1", name: "Barbell" })
					.run();
				tx.insert(schema.equipment)
					.values({ id: "eq_2", name: "Dumbbell" })
					.run();
				throw new Error("copy failed");
			}),
		).toThrow("copy failed");

		expect(savedNames()).toEqual([]);
	});

	it("shows the callback its earlier writes and returns its result", () => {
		const result = runTransaction((tx) => {
			tx.insert(schema.equipment).values({ id: "eq_1", name: "Barbell" }).run();
			tx.update(schema.equipment).set({ name: "EZ bar" }).run();
			return {
				selected: tx.select().from(schema.equipment).get()?.name,
				queried: tx.query.equipment.findMany().sync().length,
			};
		});

		expect(result).toEqual({ selected: "EZ bar", queried: 1 });
		expect(savedNames()).toEqual(["EZ bar"]);
	});

	it("rejects an async callback without keeping any of its writes", async () => {
		const callback = async (tx: Transaction) => {
			tx.insert(schema.equipment).values({ id: "eq_1", name: "Barbell" }).run();
			// biome-ignore-start lint/plugin/no-unsafe-transaction: deliberately awaited instead of run, to show an async callback's late writes are refused
			await tx
				.insert(schema.equipment)
				.values({ id: "eq_2", name: "Dumbbell" });
			await tx.insert(schema.equipment).values({ id: "eq_3", name: "Cable" });
			// biome-ignore-end lint/plugin/no-unsafe-transaction: end of the deliberate misuse
		};

		// @ts-expect-error -- the callback must be synchronous
		expect(() => runTransaction(callback)).toThrow(/synchronous/);

		// The callback resumes after the rollback; its later writes must not land.
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(savedNames()).toEqual([]);
	});

	it("rejects a query returned without being run", async () => {
		const callback = (tx: Transaction) =>
			tx.insert(schema.equipment).values({ id: "eq_1", name: "Barbell" });

		// @ts-expect-error -- a query that hasn't run is a promise too
		expect(() => runTransaction(callback)).toThrow(/synchronous/);

		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(savedNames()).toEqual([]);
	});

	it("doesn't run a query on the shared connection that the callback returned", async () => {
		const callback = () =>
			database.db
				.insert(schema.equipment)
				.values({ id: "eq_1", name: "Barbell" });

		// @ts-expect-error -- a query that hasn't run is a promise too
		expect(() => runTransaction(callback)).toThrow(/synchronous/);

		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(savedNames()).toEqual([]);
	});

	it("refuses a statement prepared in the transaction once it has ended", () => {
		const statement = runTransaction((tx) => {
			const prepared = tx
				.insert(schema.equipment)
				.values({ id: "eq_1", name: "Barbell" })
				.prepare();
			return { run: () => prepared.run() };
		});

		expect(() => statement.run()).toThrow(/already ended/);
		expect(savedNames()).toEqual([]);
	});

	it("commits the next transaction after one was rolled back", () => {
		expect(() =>
			runTransaction(() => {
				throw new Error("copy failed");
			}),
		).toThrow("copy failed");

		runTransaction((tx) =>
			tx.insert(schema.equipment).values({ id: "eq_1", name: "Barbell" }).run(),
		);

		expect(savedNames()).toEqual(["Barbell"]);
	});
});

describe("the test database", () => {
	it("commits as soon as a callback returns, as production does", async () => {
		// Async on purpose: the test database must not wait for it, as production does not.
		const result = database.db.transaction(async (tx) => {
			await Promise.resolve();
			tx.insert(schema.equipment).values({ id: "eq_1", name: "Barbell" }).run();
			throw new Error("too late to roll back");
		});

		await expect(result).rejects.toThrow("too late to roll back");
		expect(savedNames()).toEqual(["Barbell"]);
	});
});
