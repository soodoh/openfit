import type { UserConfig } from "@commitlint/types";

// Shared across openfit, openbudget and openstudy; keep the copies identical.
// Scopes are optional. When present they must be lowercase alphanumeric
// kebab-case (e.g. `deps`, `e2e`, `anki-interop`). The built-in `kebab-case`
// check would reject `e2e`, so this uses a small plugin rule instead.
const KEBAB_SCOPE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const config: UserConfig = {
	extends: ["@commitlint/config-conventional"],
	plugins: [
		{
			rules: {
				"scope-kebab-alphanumeric": ({ scope }) => {
					if (!scope) {
						return [true];
					}
					return [
						KEBAB_SCOPE_RE.test(scope),
						"scope must be lowercase alphanumeric kebab-case (e.g. e2e, anki-interop)",
					];
				},
			},
		},
	],
	rules: {
		"scope-kebab-alphanumeric": [2, "always"],
		// Squash merges discard the branch commits' bodies and footers, so their
		// line-length limits protect nothing. Header rules still apply; the
		// squash subject is linted by pr-title.yml.
		"body-max-line-length": [0],
		"footer-max-line-length": [0],
	},
};

export default config;
