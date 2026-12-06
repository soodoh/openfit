// Throwaway study: A · Ledger, B · Record cards, C · Inspector, on the fixture-only /admin route.
const $ = (id) => document.getElementById(id);
const layouts = { A: "Ledger", B: "Record cards", C: "Inspector" };
const collections = {
	exercises: ["Exercises", "Exercise", "Manage the shared exercise catalog."],
	equipment: [
		"Equipment",
		"Equipment",
		"Manage equipment names used by shared exercises.",
	],
	muscles: [
		"Muscle Groups",
		"Muscle Group",
		"Manage muscle names used by shared exercises.",
	],
	categories: ["Categories", "Category", "Manage exercise categories."],
	weightUnits: [
		"Weight Units",
		"Weight Unit",
		"Manage available weight units.",
	],
	repUnits: [
		"Repetition Units",
		"Repetition Unit",
		"Manage available repetition units.",
	],
	users: ["Users", "User", "Review user roles and update existing access."],
};
const shared = Object.keys(collections).filter((key) => key !== "users");
const exercises = [
	[
		"Barbell Bench Press",
		"Intermediate",
		"Strength",
		"Barbell",
		"Chest, Triceps",
	],
	[
		"Dumbbell Bulgarian Split Squat",
		"Intermediate",
		"Strength",
		"Dumbbells",
		"Quadriceps, Glutes",
	],
	[
		"Cable Seated Row",
		"Beginner",
		"Strength",
		"Cable Machine",
		"Lats, Upper Back",
	],
	[
		"Conventional Deadlift",
		"Intermediate",
		"Strength",
		"Barbell",
		"Hamstrings, Glutes",
	],
	["Double-Under", "Expert", "Plyometrics", "Jump Rope", "Calves"],
	["Incline Dumbbell Press", "Intermediate", "Strength", "Dumbbells", "Chest"],
	["Farmer’s Carry", "Beginner", "Strength", "Kettlebells", "Forearms, Traps"],
	[
		"Kneeling Single-Arm Cable Lat Pulldown",
		"Intermediate",
		"Strength",
		"Cable Machine",
		"Lats",
	],
	[
		"Sled Push",
		"Intermediate",
		"Strongman",
		"Sled",
		"Quadriceps, Glutes, Calves",
	],
	["Walk", "Beginner", "Cardio", "", ""],
	[
		"Single-Leg Romanian Deadlift",
		"Intermediate",
		"Strength",
		"Dumbbells",
		"Hamstrings, Glutes",
	],
	["Assisted Pull-Up", "Beginner", "Strength", "Pull-Up Bar", "Lats, Biceps"],
];
const fixtures = {
	exercises,
	equipment: [
		"Adjustable Bench",
		"Barbell",
		"Cable Machine",
		"Dumbbells",
		"EZ Curl Bar",
		"Gymnastic Rings",
		"Jump Rope",
		"Kettlebells",
		"Medicine Ball",
		"Pull-Up Bar",
		"Resistance Band",
		"Sled",
		"Trap Bar",
	],
	muscles: [
		"Biceps",
		"Calves",
		"Chest",
		"Forearms",
		"Glutes",
		"Hamstrings",
		"Lats",
		"Quadriceps",
		"Triceps",
	],
	categories: ["Cardio", "Mobility", "Plyometrics", "Strength", "Strongman"],
	weightUnits: ["kg", "lb"],
	repUnits: ["reps", "seconds"],
	users: [
		"admin@openfit.example",
		"alex@example.test",
		"ava@example.test",
		"jamie.north.longaddress@traininggroup.example.test",
		"jordan@example.test",
		"lee@example.test",
		"marco@example.test",
		"mina@example.test",
		"noor@example.test",
		"paula@example.test",
		"robin@example.test",
		"sam@example.test",
	],
};
const data = Object.fromEntries(
	Object.entries(fixtures).map(([key, values]) => [
		key,
		values.map((value, ix) => {
			const id = `${key}-${ix}`;
			if (key === "exercises") {
				const [name, level, category, equipment, muscles] = value;
				return { id, name, level, category, equipment, muscles };
			}
			if (key === "users")
				return {
					id,
					name: value,
					role: ix === 0 || ix === 9 ? "ADMIN" : "USER",
				};
			return { id, name: value };
		}),
	]),
);
const media = matchMedia("(prefers-color-scheme: dark)");
const params = new URLSearchParams(location.search);
const valid = (value, options, fallback) =>
	options.includes(value) ? value : fallback;
let variant = valid(params.get("variant"), Object.keys(layouts), "A");
let collection = valid(
	params.get("collection"),
	Object.keys(collections),
	"exercises",
);
let theme = valid(params.get("theme"), ["light", "dark", "system"], "system");
let scenario = valid(
	params.get("scenario"),
	["normal", "blocked", "empty", "loading", "unavailable"],
	"normal",
);
let search = "",
	page = 1,
	size = 10,
	selected = null,
	visible = [];
let lastShared = collection === "users" ? "exercises" : collection;
let operation = null;
let serial = 0;
const escapeHTML = (value) =>
	String(value ?? "").replace(
		/[&<>"']/g,
		(c) =>
			({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
				c
			],
	);
const icon = (path) =>
	`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
const pencil = icon(
	'<path d="M13.5 6.5l4 4M5 19l4-.9 10-10a2.8 2.8 0 0 0-4-4l-10 10z"/>',
);
const moreIcon = icon(
	'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
);
const label = () => collections[collection][0];
const noun = () => collections[collection][1].toLowerCase();
const desc = () => collections[collection][2];

function url(key = collection) {
	const query = new URLSearchParams({
		variant,
		collection: key,
		theme,
		scenario,
	});
	return `/admin?${query}`;
}
function store() {
	history.replaceState(null, "", url());
}
function applyTheme() {
	document.documentElement.dataset.theme =
		theme === "system" ? (media.matches ? "dark" : "light") : theme;
}
function setNotice(text = "") {
	$("notice").textContent = text;
}

function rowActions(item, inline = false) {
	const name = escapeHTML(item.name);
	const user = collection === "users";
	const editText = user ? "Edit role" : "Edit";
	const editLabel = user ? `Edit role for ${name}` : `Edit ${noun()} ${name}`;
	const del = `<button type="button" class="ghost delete" aria-label="Delete ${noun()} ${name}" data-action="delete" data-id="${item.id}">Delete</button>`;
	return `<div class="row-actions"><button type="button" class="ghost${inline ? "" : " icon"}" aria-label="${editLabel}" title="${editLabel}" data-action="edit" data-id="${item.id}">${inline ? editText : pencil}</button>${user ? "" : inline ? del : `<details class="more"><summary aria-label="More actions for ${name}" title="More actions">${moreIcon}</summary><div class="more-content">${del}</div></details>`}</div>`;
}
function badge(value) {
	return `<span class="badge ${value.toLowerCase()}">${escapeHTML(value.toLowerCase())}</span>`;
}
function fields(item) {
	if (collection === "users") return [["Role", badge(item.role)]];
	if (collection !== "exercises") return [];
	return [
		["Level", badge(item.level)],
		["Category", escapeHTML(item.category) || "—"],
		["Equipment", escapeHTML(item.equipment) || "—"],
		["Primary muscles", escapeHTML(item.muscles) || "—"],
	];
}
function fieldList(item) {
	const details = fields(item);
	return details.length
		? `<dl class="record-fields">${details.map(([key, val]) => `<dt>${key}</dt><dd>${val}</dd>`).join("")}</dl>`
		: "";
}
function touchMeta(item) {
	const details = fields(item).filter(([, val]) => val !== "—");
	return details.length
		? `<div class="touch-meta">${details.map(([key, val]) => `<span><span class="sr-only">${key}: </span>${val}</span>`).join('<span aria-hidden="true">·</span>')}</div>`
		: "";
}
function ledger() {
	const extra = fields(visible[0])
		.map(([key]) => `<th scope="col">${key}</th>`)
		.join("");
	return `<table class="record-table"><caption class="sr-only">${label()}</caption><thead><tr><th scope="col">${collection === "users" ? "Email" : "Name"}</th>${extra}<th scope="col" class="action-head">Actions</th></tr></thead><tbody>${visible
		.map(
			(item) =>
				`<tr><th scope="row">${escapeHTML(item.name)}</th>${fields(item)
					.map(([, val]) => `<td>${val}</td>`)
					.join("")}<td class="action-cell">${rowActions(item)}</td></tr>`,
		)
		.join("")}</tbody></table>
  <ul class="touch-list" aria-label="${label()}">${visible.map((item) => `<li class="touch-row"><span class="touch-name">${escapeHTML(item.name)}</span>${rowActions(item)}${touchMeta(item)}</li>`).join("")}</ul>`;
}
function cards() {
	return `<ul class="record-grid" aria-label="${label()}">${visible.map((item) => `<li class="record-card"><h3>${escapeHTML(item.name)}</h3>${fieldList(item)}${rowActions(item, true)}</li>`).join("")}</ul>`;
}
function inspector() {
	return `<div class="inspector"><ul class="picker-list" aria-label="${label()}">${visible.map((item) => `<li><button type="button" aria-pressed="${item.id === selected.id}" data-action="pick" data-id="${item.id}">${escapeHTML(item.name)}</button></li>`).join("")}</ul><div class="detail"><div class="eyebrow">Selected ${noun()}</div><h3>${escapeHTML(selected.name)}</h3>${fieldList(selected)}${rowActions(selected, true)}</div></div>`;
}
function empty(title, description, action = "") {
	return `<div class="empty"><h3>${title}</h3><p>${description}</p>${action}</div>`;
}

function renderRows() {
	const match = search.trim().toLowerCase();
	const available = scenario === "normal" || scenario === "blocked";
	const results = available
		? data[collection].filter(({ name }) => name.toLowerCase().includes(match))
		: [];
	const pages = Math.max(1, Math.ceil(results.length / size));
	page = Math.min(page, pages);
	const start = (page - 1) * size;
	visible = results.slice(start, start + size);
	selected = visible.find(({ id }) => id === selected?.id) ?? visible[0];
	$("count").textContent = results.length
		? `${start + 1}–${start + visible.length} of ${results.length}`
		: "0 results";
	$("prev").disabled = page <= 1;
	$("next").disabled = page >= pages;
	$("jump-label").hidden = pages <= 1;
	$("jump").innerHTML = Array.from(
		{ length: pages },
		(_, ix) => `<option value="${ix + 1}">${ix + 1} / ${pages}</option>`,
	).join("");
	$("jump").value = page;
	$("count").parentElement.hidden =
		scenario === "loading" || scenario === "unavailable";
	let html;
	if (scenario === "loading")
		html = empty("Loading…", `Fetching ${label().toLowerCase()}.`);
	else if (scenario === "unavailable")
		html = empty(
			`Couldn’t load ${label().toLowerCase()}`,
			"Results are unavailable. Your search is unchanged.",
			'<button type="button" data-action="retry">Retry</button>',
		);
	else if (!visible.length && match)
		html = empty(
			"No matches",
			`No ${label().toLowerCase()} found for “${escapeHTML(search.trim())}”.`,
			'<button type="button" data-action="clear">Clear search</button>',
		);
	else if (!visible.length)
		html = empty(
			`No ${label().toLowerCase()} yet`,
			collection === "users"
				? "No user roles to manage."
				: "Use Add to create the first entry.",
		);
	else
		html = variant === "A" ? ledger() : variant === "B" ? cards() : inspector();
	$("records").innerHTML = html;
}
function render() {
	$("variant").textContent = `${variant} · ${layouts[variant]}`;
	$("theme").value = theme;
	$("scenario").value = scenario;
	const users = collection === "users";
	document.querySelectorAll("[data-area]").forEach((link) => {
		const atUsers = link.dataset.area === "users";
		const key = atUsers ? "users" : lastShared;
		link.href = url(key);
		if (users === atUsers) link.setAttribute("aria-current", "page");
		else link.removeAttribute("aria-current");
	});
	$("wide-directory").hidden = users;
	$("narrow-directory").hidden = users;
	$("wide-directory").innerHTML = shared
		.map(
			(key) =>
				`<a href="${url(key)}" data-collection="${key}"${key === collection ? ' aria-current="page"' : ""}>${collections[key][0]}</a>`,
		)
		.join("");
	$("directory").innerHTML = shared
		.map((key) => `<option value="${key}">${collections[key][0]}</option>`)
		.join("");
	if (!users) $("directory").value = collection;
	$("collection-title").textContent = label();
	$("description").textContent = desc();
	$("search-label").textContent = `Search ${label().toLowerCase()}`;
	$("search").placeholder = users ? "Email address" : "Search by name";
	$("search").value = search;
	$("size").value = size;
	$("add").hidden = users;
	$("add").textContent = `+ Add ${collections[collection][1].toLowerCase()}`;
	renderRows();
}
function changeCollection(key, source) {
	if (collection === key) return;
	collection = key;
	if (key !== "users") lastShared = key;
	search = "";
	page = 1;
	size = 10;
	selected = null;
	setNotice();
	store();
	render();
	if (source === "wide")
		$("wide-directory").querySelector("[aria-current]").focus();
}
function cycle(by) {
	const keys = Object.keys(layouts);
	variant = keys[(keys.indexOf(variant) + keys.length + by) % keys.length];
	store();
	render();
}
function focusAction(action, id) {
	const nodes = $("records").querySelectorAll(
		`[data-action="${action}"][data-id="${id}"]`,
	);
	const target = [...nodes].find((node) => node.getClientRects().length);
	if (target) target.focus();
	return Boolean(target);
}

function openTask(action, item, trigger) {
	const remove = action === "delete";
	const user = collection === "users";
	const exercise = collection === "exercises";
	const stub = exercise && !remove;
	const add = action === "add";
	const original = user ? item.role : (item?.name ?? "");
	operation = { action, item, original, trigger, pending: false, stub };
	$("task-kind").textContent = remove
		? "Destructive action"
		: `Admin / ${label()}`;
	$("task-title").textContent = remove
		? `Delete ${noun()}?`
		: user
			? "Edit user role"
			: `${add ? "Add" : "Edit"} ${noun()}`;
	$("task-description").textContent = remove
		? `“${item.name}” will be permanently removed. This action cannot be undone.`
		: user
			? `Update the role for ${item.name}.`
			: exercise
				? "This study shows the entry point only. The existing exercise form and fields are unchanged."
				: add
					? `Create a shared ${noun()} name.`
					: `Update the name of “${item.name}”.`;
	$("task-fields").innerHTML =
		remove || stub
			? ""
			: user
				? '<label for="value">Role</label><select id="value"><option value="USER">User</option><option value="ADMIN">Admin</option></select>'
				: '<label for="value">Name</label><input id="value" autocomplete="off" />';
	if ($("value")) $("value").value = original;
	const commit = $("commit");
	commit.className = remove ? "danger" : "primary";
	commit.textContent = remove
		? `Delete ${noun()}`
		: add
			? `Add ${noun()}`
			: "Save changes";
	commit.hidden = stub;
	commit.disabled = user;
	commit.removeAttribute("aria-disabled");
	$("cancel").textContent = stub ? "Close" : "Cancel";
	$("cancel").disabled = false;
	taskError("");
	$("task").showModal();
	// Start destructive confirmations on the safe action; avoid summoning a phone keyboard on open.
	if (remove || stub || matchMedia("(max-width:680px)").matches)
		$("cancel").focus();
	else $("value").focus();
}
function taskError(message, invalid = false) {
	const error = $("task-error");
	error.hidden = !message;
	error.textContent = message;
	const value = $("value");
	if (!value) return;
	if (message) value.setAttribute("aria-describedby", "task-error");
	else value.removeAttribute("aria-describedby");
	if (invalid) value.setAttribute("aria-invalid", "true");
	else value.removeAttribute("aria-invalid");
}
function closeTask(refresh = false) {
	const { action, item, trigger } = operation;
	operation = null;
	$("task").close();
	if (refresh) renderRows();
	if (trigger.isConnected && trigger.getClientRects().length) trigger.focus();
	else if (action === "edit" && item && focusAction("edit", item.id)) return;
	else if (action === "delete" && selected && focusAction("edit", selected.id))
		return;
	else $("collection-title").focus();
}
$("task").addEventListener("cancel", (event) => {
	event.preventDefault();
	if (
		!operation.pending &&
		(!$("value") || $("value").value === operation.original)
	)
		closeTask();
});
$("cancel").addEventListener("click", () => {
	if (!operation.pending) closeTask();
});
$("task-form").addEventListener("input", () => {
	taskError("");
	if (collection === "users")
		$("commit").disabled = $("value").value === operation.original;
});
$("task-form").addEventListener("submit", async (event) => {
	event.preventDefault();
	if (!operation || operation.pending || operation.stub || $("commit").disabled)
		return;
	const { action, item } = operation;
	const remove = action === "delete";
	const add = action === "add";
	const value = $("value")?.value.trim();
	if (!remove && !value) {
		taskError("Name is required.", true);
		$("value").focus();
		return;
	}
	taskError("");
	operation.pending = true;
	const commit = $("commit");
	const commitText = commit.textContent;
	commit.textContent = remove ? "Deleting…" : "Saving…";
	commit.setAttribute("aria-disabled", "true");
	$("cancel").disabled = true;
	if ($("value")) $("value").disabled = true;
	await new Promise((resolve) => setTimeout(resolve, 450));
	operation.pending = false;
	if (scenario === "blocked") {
		commit.textContent = commitText;
		commit.removeAttribute("aria-disabled");
		$("cancel").disabled = false;
		if ($("value")) $("value").disabled = false;
		if (remove) {
			taskError(
				collection === "exercises"
					? "Failed to delete exercise."
					: "Failed to delete lookup.",
			);
			commit.hidden = true;
			$("cancel").textContent = "Close";
			$("cancel").focus();
		} else {
			taskError(
				`Couldn’t ${add ? "add" : "save"} this ${collection === "users" ? "role" : noun()}. Try again.`,
			);
		}
		return;
	}
	if (remove)
		data[collection] = data[collection].filter(({ id }) => id !== item.id);
	else if (add)
		data[collection].unshift({ id: `new-${++serial}`, name: value });
	else if (collection === "users") item.role = value;
	else item.name = value;
	setNotice(
		remove
			? `Deleted “${item.name}”.`
			: add
				? `Added “${value}”.`
				: "Changes saved.",
	);
	closeTask(true);
});

$("records").addEventListener("click", (event) => {
	const button = event.target.closest("button[data-action]");
	if (!button) return;
	const { action, id } = button.dataset;
	const item = visible.find((row) => row.id === id);
	if (action === "retry") {
		scenario = "normal";
		store();
		render();
		$("search").focus();
	} else if (action === "clear") {
		search = "";
		page = 1;
		render();
		$("search").focus();
	} else if (action === "pick") {
		const scrollTop = button.closest(".picker-list").scrollTop;
		selected = item;
		renderRows();
		$("records").querySelector(".picker-list").scrollTop = scrollTop;
		focusAction("pick", id);
	} else if (item) {
		const more = button.closest(".more");
		const trigger = more ? more.querySelector("summary") : button;
		if (more) more.open = false;
		selected = item;
		openTask(action, item, trigger);
	}
});
document.addEventListener("click", (event) => {
	const inside = event.target.closest(".more");
	document.querySelectorAll(".more[open]").forEach((menu) => {
		if (menu !== inside) menu.open = false;
	});
	const link = event.target.closest("a[data-area],a[data-collection]");
	if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
		return;
	event.preventDefault();
	changeCollection(
		new URL(link.href).searchParams.get("collection"),
		link.dataset.collection ? "wide" : "area",
	);
});
$("directory").addEventListener("change", (event) =>
	changeCollection(event.target.value, "narrow"),
);
$("add").addEventListener("click", () => openTask("add", null, $("add")));
$("search").addEventListener("input", () => {
	search = $("search").value;
	page = 1;
	setNotice();
	renderRows();
});
$("size").addEventListener("change", () => {
	size = Number($("size").value);
	page = 1;
	renderRows();
});
function turn(by) {
	page += by;
	renderRows();
	if (document.activeElement.disabled) $(by > 0 ? "prev" : "next").focus();
}
$("prev").addEventListener("click", () => turn(-1));
$("next").addEventListener("click", () => turn(1));
$("jump").addEventListener("change", () => {
	page = Number($("jump").value);
	renderRows();
});
$("variant-prev").addEventListener("click", () => cycle(-1));
$("variant-next").addEventListener("click", () => cycle(1));
$("theme").addEventListener("change", () => {
	theme = $("theme").value;
	applyTheme();
	store();
	render();
});
$("scenario").addEventListener("change", () => {
	scenario = $("scenario").value;
	page = 1;
	setNotice();
	store();
	render();
});
media.addEventListener("change", applyTheme);
document.addEventListener("keydown", (event) => {
	if (operation) return;
	if (event.key === "Escape") {
		const open = document.querySelector(".more[open]");
		if (open) {
			open.open = false;
			open.querySelector("summary").focus();
		}
		return;
	}
	if (
		event.target.closest("input,textarea,select,[contenteditable],.more") ||
		event.metaKey ||
		event.ctrlKey ||
		event.altKey
	)
		return;
	if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
		event.preventDefault();
		cycle(event.key === "ArrowLeft" ? -1 : 1);
	}
});
applyTheme();
render();
