import { execFileSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";
import { registerFreshUser } from "@/e2e/utils/auth.helper";

export type Theme = "light" | "dark";

const lookupTables = {
	categories: "categories",
	equipment: "equipment",
	muscleGroups: "muscle_groups",
	repetitionUnits: "repetition_units",
	weightUnits: "weight_units",
} as const;
type LookupType = keyof typeof lookupTables;
type SharedTable = (typeof lookupTables)[LookupType] | "exercises";

/** The disposable SQLite file `scripts/visual-test.sh app` migrates; any other is refused. */
export function visualDatabase(): string {
	const database = process.env.DATABASE_URL;
	if (!database?.startsWith("file:") || !database.endsWith("/visual.sqlite")) {
		throw new Error(
			"Use the disposable database in scripts/visual-test.sh app",
		);
	}
	return database.slice(5);
}

/** Runs a short Bun script against the visual database, passing `args` as `process.argv[2…]`. */
export function runSqlite(script: string, ...args: string[]): void {
	execFileSync("bun", [
		"-e",
		`
		import { Database } from "bun:sqlite";
		const database = new Database(process.argv[1], { create: false });
		database.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000");
		${script}
		database.close();
	`,
		visualDatabase(),
		...args,
	]);
}

export type VisualUser = {
	/** Posts JSON as the user, expects success and returns the parsed body. */
	post: <T>(path: string, data: Record<string, unknown>) => Promise<T>;
	/** Creates (once per name) a shared lookup, removed after the capture. */
	lookup: (type: LookupType, name: string) => Promise<string>;
	/** Creates a shared catalog exercise, removed after the capture. */
	catalogExercise: (data: Record<string, unknown>) => Promise<string>;
};

/**
 * Registers a new user with `theme` saved and runs `capture`. That user is the database's
 * only one, so an administrator. Afterwards the user is removed, cascading to its own
 * data, along with the shared lookups and catalog exercises it created, so the next case
 * (and the guest captures that need First-user bootstrap) start from an empty database.
 */
export async function withVisualUser(
	page: Page,
	baseURL: string | undefined,
	options: { prefix: string; theme: Theme },
	capture: (user: VisualUser) => Promise<void>,
): Promise<void> {
	visualDatabase();
	const created: [SharedTable, string][] = [];
	const lookups = new Map<string, string>();
	let email: string | undefined;
	const post = async <T>(
		path: string,
		data: Record<string, unknown>,
	): Promise<T> => {
		const response = await page.request.post(path, { data });
		await expect(response).toBeOK();
		return response.json();
	};
	const user: VisualUser = {
		post,
		lookup: async (type, name) => {
			const key = `${type}:${name}`;
			const existing = lookups.get(key);
			if (existing) return existing;
			const { id } = await post<{ id: string }>("/api/admin/lookups", {
				type,
				name,
			});
			lookups.set(key, id);
			created.push([lookupTables[type], id]);
			return id;
		},
		catalogExercise: async (data) => {
			const { id } = await post<{ id: string }>("/api/admin/exercises", data);
			created.push(["exercises", id]);
			return id;
		},
	};
	try {
		email = await registerFreshUser(
			page,
			baseURL,
			`visual-${options.prefix}`,
			"Tempo",
		);
		await expect(
			await page.request.patch("/api/user-profile", {
				data: { theme: options.theme },
			}),
		).toBeOK();
		await capture(user);
	} finally {
		if (email) {
			// Newest first, so exercises go before the lookups they reference.
			runSqlite(
				`
				database.run("DELETE FROM users WHERE email = ?", [process.argv[2]]);
				for (const [table, id] of JSON.parse(process.argv[3])) {
					database.run("DELETE FROM " + table + " WHERE id = ?", [id]);
				}
			`,
				email,
				JSON.stringify([...created].reverse()),
			);
		}
	}
}

/** Stores the theme override the app reads before it renders. */
export async function preferTheme(page: Page, theme: Theme): Promise<void> {
	await page.addInitScript(
		(preference) => localStorage.setItem("theme", preference),
		theme,
	);
}

/** Waits for the theme, the shared logo and the self-hosted font before a capture. */
export async function settle(page: Page, theme: Theme): Promise<void> {
	await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`));
	await page.evaluate(async () => {
		const logo = new Image();
		logo.src = "/logo.svg";
		await logo.decode();
		await document.fonts.ready;
	});
}
