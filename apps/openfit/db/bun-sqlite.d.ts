declare module "bun:sqlite" {
	export class Database {
		constructor(filename: string, options?: unknown);
		exec(sql: string): this;
		close(throwOnError?: boolean): void;
	}
}

// Bun sets import.meta.main in the entry module.
interface ImportMeta {
	readonly main: boolean;
}
