/**
 * The migrated test database as the app's `@/db`. A test file replaces the
 * module with `vi.mock("@/db", () => import("@/test/db-mock"))`, and seeds or
 * reads the same database through the `database` it imports from here. Vitest
 * isolates test files, so each one gets its own.
 *
 * A file that calls `vi.resetModules` returns `{ db: database.db }` from its
 * factory instead: importing this module again would build a second database.
 */

import { createTestDatabase } from "./test-db";

export const database = await createTestDatabase();
export const db = database.db;
