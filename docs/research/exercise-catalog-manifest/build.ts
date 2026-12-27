// Validates catalog.txt against the locked rules and generates the manifest.
// Usage: bun build.ts [--check]
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const dir = import.meta.dir;
const read = (f: string) => readFileSync(`${dir}/${f}`, "utf8");
const seed = await import("../../../apps/openfit/db/seedData/exercises.ts");
const legacy = Object.values(seed).find(Array.isArray) as {
	name: string;
	category: string;
	equipment: string | null;
}[];
const errors: string[] = [];
const err = (s: string) => errors.push(s);

const EQUIP: Record<string, string> = {
	bodyweight: "Bodyweight",
	barbell: "Barbell",
	dumbbell: "Dumbbell",
	"ez-curl-bar": "EZ Curl Bar",
	"trap-bar": "Trap Bar",
	kettlebell: "Kettlebell",
	"weight-plate": "Weight Plate",
	cable: "Cable",
	machine: "Machine",
	"smith-machine": "Smith Machine",
	"pull-up-bar": "Pull-Up Bar",
	"dip-bars": "Dip Bars",
	"rings-suspension": "Rings / Suspension",
	"resistance-band": "Resistance Band",
	"medicine-ball": "Medicine Ball",
	"stability-ball": "Stability Ball",
	"foam-roller": "Foam Roller",
	"plyo-box": "Plyo Box",
	sled: "Sled",
	"cardio-machine": "Cardio Machine",
	other: "Other",
};
const CATS: Record<string, string> = {
	strength: "Strength",
	powerlifting: "Powerlifting",
	"olympic-weightlifting": "Olympic Weightlifting",
	strongman: "Strongman",
	plyometrics: "Plyometrics",
	cardio: "Cardio",
	mobility: "Mobility",
};
const DISC: Record<string, [string, number, number]> = {
	strength: ["Strength / hypertrophy", 200, 220],
	"bodyweight-core": ["Bodyweight, calisthenics, core", 50, 60],
	powerlifting: ["Powerlifting", 15, 20],
	olympic: ["Olympic lifting", 18, 22],
	functional: ["Kettlebell, functional, strongman", 35, 40],
	plyometrics: ["Plyometrics", 15, 20],
	cardio: ["Cardio / conditioning", 15, 18],
	mobility: ["Mobility", 35, 40],
};
const LEQ: Record<string, string> = {
	"body only": "bodyweight",
	null: "bodyweight",
	bands: "resistance-band",
	kettlebells: "kettlebell",
	"e-z curl bar": "ez-curl-bar",
	"foam roll": "foam-roller",
	"medicine ball": "medicine-ball",
	"exercise ball": "stability-ball",
};
const LCAT: Record<string, string> = {
	stretching: "mobility",
	"olympic weightlifting": "olympic-weightlifting",
};

export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const slug = (s: string) =>
	s
		.toLowerCase()
		.replace(/['’]/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
type Entry = {
	catalogKey: string;
	name: string;
	discipline: string;
	category: string;
	equipment: string | null;
	aliases: { alias: string; importDefault: boolean }[];
	legacySource: string | null;
	foldedLegacy: string[];
};
const entries: Entry[] = [];
let disc = "",
	cat = "";
read("catalog.txt")
	.split("\n")
	.forEach((line, i) => {
		if (!line.trim() || line.startsWith("//")) return;
		if (line.startsWith("## ")) {
			[disc, cat] = line.slice(3).split(" / ") as [string, string];
			if (!DISC[disc] || !CATS[cat]) err(`line ${i + 1}: bad header`);
			return;
		}
		const f = line.split("|").map((x) => x.trim());
		if (f.length < 4) {
			err(`line ${i + 1}: needs 4 fields: ${line}`);
			return;
		}
		const [name, eq, al, src, over] = f as [
			string,
			string,
			string,
			string,
			string?,
		];
		if (!EQUIP[eq]) err(`${name}: unknown equipment ${eq}`);
		if (over && !CATS[over]) err(`${name}: unknown category ${over}`);
		const list = (s: string) =>
			s
				.split(" ; ")
				.map((x) => x.trim())
				.filter(Boolean);
		const srcs = list(src);
		const plain = srcs.filter((s) => !s.startsWith("+"));
		if (plain.length > 1) err(`${name}: more than one content source`);
		entries.push({
			catalogKey: slug(name),
			name,
			discipline: disc,
			category: over || cat,
			equipment: eq === "bodyweight" ? null : eq,
			aliases: list(al).map((a) => ({
				alias: a.replace(/\*$/, ""),
				importDefault: a.endsWith("*"),
			})),
			legacySource: plain[0] ?? null,
			foldedLegacy: srcs
				.filter((s) => s.startsWith("+"))
				.map((s) => s.slice(1)),
		});
	});

// Names and keys
const byNorm = new Map<string, Entry>();
const keys = new Set<string>();
for (const e of entries) {
	if (byNorm.has(norm(e.name))) err(`duplicate name ${e.name}`);
	byNorm.set(norm(e.name), e);
	if (
		keys.has(e.catalogKey) ||
		!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.catalogKey)
	)
		err(`bad key ${e.catalogKey}`);
	keys.add(e.catalogKey);
	const n = e.name;
	if (/[(),]| - /.test(n) || (n.includes("/") && !n.includes("90/90")))
		err(`punctuation: ${n}`);
	if (
		/\b(Alternating|Alternate|One-Arm|One-Leg\w*|Weighted|DB|BB|KB|Flye|Tricep|Bicep|Pull ?Up|Push ?Up|Sit ?Up|Step ?Up)\b/.test(
			n.replace(/(Pull|Push|Sit|Step|Chin)-Up/g, ""),
		)
	)
		err(`banned wording: ${n}`);
	for (const w of n.split(/[\s-]+/))
		if (!/^[A-Z0-9]/.test(w) && !["and", "to", "the"].includes(w))
			err(`not Title Case: ${n}`);
	const m =
		n !== "Barbell Overhead Press" &&
		n.match(
			/^(Barbell|Dumbbell|EZ Bar|Cable|Machine|Smith Machine|Kettlebell|Band) (Incline|Decline|Seated|Standing|Lying|Bent-Over|Close-Grip|Reverse-Grip|Wide-Grip|Single-Arm|Single-Leg|Chest-Supported|Overhead)\b/,
		);
	if (m) err(`modifier after equipment: ${n}`);
}
// Aliases
const owners = new Map<string, { e: Entry; a: Entry["aliases"][number] }[]>();
for (const e of entries)
	for (const a of e.aliases) {
		const k = norm(a.alias);
		if (byNorm.has(k))
			err(
				`alias "${a.alias}" on ${e.name} equals official name ${byNorm.get(k)?.name}`,
			);
		const o = owners.get(k) ?? [];
		if (o.some((x) => x.e === e))
			err(`alias repeated on ${e.name}: ${a.alias}`);
		o.push({ e, a });
		owners.set(k, o);
	}
for (const o of owners.values()) {
	const [first] = o;
	if (!first) continue;
	const defaults = o.filter((x) => x.a.importDefault);
	if (o.length === 1) {
		if (defaults.length)
			err(`unshared alias marked "*": ${first.a.alias} on ${first.e.name}`);
		first.a.importDefault = true;
	} else if (defaults.length !== 1) {
		err(
			`shared alias "${first.a.alias}" has ${defaults.length} defaults: ${o.map((x) => x.e.name).join(", ")}`,
		);
	}
}
// Benchmark evidence
const evidence: Record<string, string[]> = JSON.parse(read("evidence.json"));
for (const e of entries)
	if (!evidence[e.catalogKey]) err(`no evidence record: ${e.name}`);
for (const k in evidence)
	if (!keys.has(k)) err(`evidence for unknown key ${k}`);
const thin = entries.filter((e) => {
	const v = evidence[e.catalogKey] ?? [];
	return v.length < 2 && !v.includes("programs");
});
const AUDIT = new Set(
	read("audit-staples.txt")
		.split("\n")
		.map((x) => x.trim())
		.filter(Boolean),
);
for (const a of AUDIT)
	if (!byNorm.has(norm(a))) err(`audit staple is not an entry: ${a}`);
const why = (e: Entry) =>
	AUDIT.has(e.name)
		? "Named as a missing staple in the audit"
		: e.discipline === "mobility"
			? "Mobility: the lifting libraries barely cover it"
			: e.equipment === "resistance-band"
				? "Only band option for this muscle or pattern"
				: "Distinct movement, not a variation of another entry";
// Legacy coverage
const removed = new Map<string, string>();
const REASONS: Record<string, string> = {};
let code = "";
if (existsSync(`${dir}/removed.txt`))
	for (const line of read("removed.txt").split("\n")) {
		if (!line.trim() || line.startsWith("//")) continue;
		if (line.startsWith("## ")) {
			const [c = "", ...d] = line.slice(3).split(": ");
			code = c;
			REASONS[code] = d.join(": ");
			continue;
		}
		for (const n of line
			.split(" ; ")
			.map((x) => x.trim())
			.filter(Boolean)) {
			if (removed.has(n)) err(`removed twice: ${n}`);
			removed.set(n, code);
		}
	}
const names = new Set(legacy.map((l) => l.name));
const used = new Map<string, string>();
const use = (n: string, by: string) => {
	if (!names.has(n)) err(`not a legacy row: "${n}" (${by})`);
	if (used.has(n)) err(`legacy row used twice: "${n}" (${used.get(n)}, ${by})`);
	used.set(n, by);
};
for (const e of entries) {
	if (e.legacySource) use(e.legacySource, e.name);
	for (const n of e.foldedLegacy) use(n, e.name);
}
for (const [n, c] of removed) use(n, `removed:${c}`);
const missing = legacy.filter((l) => !used.has(l.name));
if (missing.length)
	err(
		`${missing.length} legacy rows without a disposition:\n  ${missing.map((l) => l.name).join(" ; ")}`,
	);
const srcOf = new Map(
	entries.flatMap((e) =>
		e.legacySource ? [[e.legacySource, e] as const] : [],
	),
);
const foldOf = new Map(
	entries.flatMap((e) => e.foldedLegacy.map((n) => [n, e] as const)),
);
const legacyOut = legacy.map((l) => {
	const e = srcOf.get(l.name);
	if (e) {
		const ch: string[] = [];
		if (l.name !== e.name) ch.push("name");
		const leq = LEQ[String(l.equipment)] ?? l.equipment;
		if (leq !== (e.equipment ?? "bodyweight"))
			ch.push(
				`equipment (${l.equipment ?? "none"} → ${EQUIP[e.equipment ?? "bodyweight"]})`,
			);
		const lc = LCAT[l.category] ?? l.category;
		if (lc !== e.category)
			ch.push(`category (${l.category} → ${CATS[e.category]})`);
		return {
			name: l.name,
			disposition: ch.length ? "fix" : "keep",
			target: e.catalogKey,
			detail: ch.join(", "),
		};
	}
	const f = foldOf.get(l.name);
	if (f)
		return {
			name: l.name,
			disposition: "folded",
			target: f.catalogKey,
			detail: "",
		};
	return {
		name: l.name,
		disposition: "removed",
		target: null,
		detail: removed.get(l.name) ?? "?",
	};
});

const count = <T>(xs: T[], f: (x: T) => string) => {
	const totals: Record<string, number> = {};
	for (const x of xs) totals[f(x)] = (totals[f(x)] ?? 0) + 1;
	return totals;
};
console.log(
	entries.length,
	"entries;",
	count(entries, (e) => e.discipline),
	count(legacyOut, (l) => l.disposition),
	"new:",
	entries.filter((e) => !e.legacySource).length,
);
if (errors.length) {
	console.error(errors.join("\n"));
	process.exit(1);
}
if (process.argv.includes("--check")) process.exit(0);

const cell = (s: string) => s.replace(/\|/g, "\\|");
const LN: Record<string, string> = {
	hevy: "Hevy",
	strong: "Strong",
	exrx: "ExRx",
	boostcamp: "Boostcamp",
	macrofactor: "MacroFactor",
	programs: "programs",
};
const LIBS = (e: Entry) =>
	(evidence[e.catalogKey] ?? []).map((l) => LN[l]).join(", ") || "none found";
const eqName = (e: Entry) => EQUIP[e.equipment ?? "bodyweight"];
const al = (e: Entry) =>
	e.aliases
		.map((a) =>
			(owners.get(norm(a.alias))?.length ?? 0) > 1
				? `${a.alias}${a.importDefault ? " **(default)**" : " (shared)"}`
				: a.alias,
		)
		.join(", ");
writeFileSync(
	`${dir}/exercises.json`,
	`${JSON.stringify(entries, null, "\t")}\n`,
);
writeFileSync(
	`${dir}/legacy.json`,
	`${JSON.stringify(legacyOut, null, "\t")}\n`,
);
let md = `# Exercise catalog: exercises\n\nGenerated by \`build.ts\` from \`catalog.txt\`. ${entries.length} exercises. **(default)** marks the exercise that import resolves a shared alias to.\n`;
for (const d in DISC) {
	const es = entries.filter((e) => e.discipline === d);
	md += `\n## ${DISC[d]?.[0]} (${es.length})\n\n| Name | catalogKey | Category | Equipment | Aliases | Content from | Seen in |\n|---|---|---|---|---|---|---|\n${es.map((e) => `| ${e.name} | \`${e.catalogKey}\` | ${CATS[e.category]} | ${eqName(e)} | ${cell(al(e))} | ${e.legacySource ?? "**new**"} | ${LIBS(e)} |`).join("\n")}\n`;
}
writeFileSync(`${dir}/exercises.md`, md);
let lm = `# Exercise catalog: legacy dispositions\n\nGenerated by \`build.ts\`. One row for each of the ${legacy.length} legacy exercises. These record where content came from; there is no history mapping.\n\n- **keep**: same name, equipment and category\n- **fix**: carried over with the listed fields corrected\n- **folded**: a variation covered by the named entry\n- **removed**: dropped, with a reason code\n\n| Reason | Meaning | Rows |\n|---|---|---|\n${Object.entries(
	REASONS,
)
	.map(
		([c, d]) =>
			`| \`${c}\` | ${d} | ${[...removed.values()].filter((x) => x === c).length} |`,
	)
	.join(
		"\n",
	)}\n\n| Legacy exercise | Disposition | New exercise | Detail |\n|---|---|---|---|\n`;
const nameOf = new Map(entries.map((e) => [e.catalogKey, e.name]));
lm += legacyOut
	.map(
		(l) =>
			`| ${l.name} | ${l.disposition} | ${l.target ? nameOf.get(l.target) : ""} | ${l.disposition === "removed" ? `\`${l.detail}\`` : l.detail} |`,
	)
	.join("\n");
writeFileSync(`${dir}/legacy.md`, `${lm}\n`);

let tm = `# Exercise catalog: thin evidence\n\nGenerated by \`build.ts\`. These ${thin.length} exercises were found in fewer than two benchmark libraries and in no sampled program. The two-library test applies to variations of another exercise; these are kept for the reason given.\n`;
for (const r of [...new Set(thin.map(why))]) {
	const es = thin.filter((e) => why(e) === r);
	tm += `\n## ${r} (${es.length})\n\n${es.map((e) => `- ${e.name} (${LIBS(e)})`).join("\n")}\n`;
}
writeFileSync(`${dir}/thin-evidence.md`, tm);
console.log("thin:", thin.length, count(thin, why));
