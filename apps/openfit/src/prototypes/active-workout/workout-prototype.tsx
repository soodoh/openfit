// Throwaway HITL study: three ways to log the same workout at /workout?variant=A|B|C.
import * as Dialog from "@radix-ui/react-dialog";
import {
	ArrowLeft,
	ArrowRight,
	Calculator,
	Check,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	Circle,
	Clock,
	Dumbbell,
	Ellipsis,
	Layers,
	List,
	Play,
	Plus,
	RotateCcw,
	Timer,
	X,
} from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
	type ClockState,
	duration,
	fieldError,
	type Group,
	idleClock,
	remainingAt,
	type SetRow,
	sampleWorkout,
	startClock,
} from "./fixture";
import {
	BulkForm,
	FinishForm,
	PlatesForm,
	RestControls,
	SetForm,
	useNow,
} from "./panels";
import "./workout.css";

const variants = ["A", "B", "C"] as const;
type Variant = (typeof variants)[number];
const names = { A: "Open cards", B: "Set focus", C: "Ledger" };
const destinations = ["Dashboard", "Routines", "Exercises", "Logs"] as const;
type Destination = (typeof destinations)[number];
type Overlay =
	| { type: "rest" | "finish" | "account" | "notes" }
	| { type: "tools" | "bulk" | "plates"; group: Group }
	| { type: "set"; row: SetRow; editFields: boolean }
	| { type: "timed"; row: SetRow };

function getVariant(): Variant {
	const value = new URLSearchParams(window.location.search).get("variant");
	return value === "B" || value === "C" ? value : "A";
}

function cycleVariant(offset: number) {
	const next =
		variants[
			(variants.indexOf(getVariant()) + offset + variants.length) %
				variants.length
		];
	const url = new URL(window.location.href);
	url.searchParams.set("variant", next);
	window.history.replaceState(null, "", url);
	return next;
}

function Elapsed({ started }: { started: number }) {
	return (
		<span className="digits">
			{duration(Math.max(0, Math.floor((useNow() - started) / 1000)), true)}
		</span>
	);
}

function RestBadge({
	clock,
	onClick,
}: {
	clock: ClockState;
	onClick: () => void;
}) {
	const remaining = remainingAt(clock, useNow());
	const active = remaining > 0 && clock.end !== null;
	const finished = clock.end !== null && !remaining;
	return (
		<button
			type="button"
			className={`control rest-button ${active ? "tint-active" : finished ? "tint-done" : ""}`}
			onClick={onClick}
		>
			<Timer size={18} aria-hidden="true" />{" "}
			<span>
				{finished ? "Rest done" : remaining && !active ? "Rest paused" : "Rest"}
			</span>
			{remaining > 0 && (
				<strong className="digits">{duration(remaining)}</strong>
			)}
			{finished && (
				<span className="sr-only" role="status">
					Rest timer complete
				</span>
			)}
		</button>
	);
}

function Completion({
	row,
	onClick,
	big = false,
}: {
	row: SetRow;
	onClick: () => void;
	big?: boolean;
}) {
	return (
		<button
			type="button"
			className={`control completion ${row.done ? "tint-done" : big ? "primary" : "tint-active"} ${big ? "wide" : ""}`}
			aria-label={`${row.done ? "Unmark" : "Complete"} ${row.exercise} set ${row.round}`}
			aria-pressed={Boolean(row.done)}
			onClick={onClick}
		>
			{row.done || big ? (
				<Check aria-hidden="true" size={21} />
			) : (
				<Circle aria-hidden="true" size={16} />
			)}
			{big && (row.done ? "Unmark set" : "Complete set")}
		</button>
	);
}

function TimedAction({
	row,
	clock,
	start,
	complete,
	big,
}: {
	row: SetRow;
	clock?: ClockState;
	start: () => void;
	complete: () => void;
	big: boolean;
}) {
	const now = useNow();
	const remaining = clock ? remainingAt(clock, now) : 0;
	if (row.done) return <Completion row={row} onClick={complete} big={big} />;
	return (
		<button
			type="button"
			className={`control timed-action ${big ? "primary wide" : "tint-active"}`}
			onClick={start}
			aria-label={
				clock
					? `Open timer for ${row.exercise} set ${row.round}`
					: `Start ${row.exercise} set ${row.round}`
			}
		>
			{clock ? (
				<Timer size={18} aria-hidden="true" />
			) : (
				<Play size={17} aria-hidden="true" />
			)}
			{big &&
				(remaining > 0
					? duration(remaining)
					: clock
						? "Open set timer"
						: "Start timed set")}
		</button>
	);
}

type LayoutProps = {
	groups: Group[];
	current?: string;
	selected?: string;
	select: (id: string) => void;
	change: (id: string, patch: Partial<SetRow>) => void;
	complete: (row: SetRow) => void;
	timed?: { id: string; clock: ClockState };
	startTimed: (row: SetRow) => void;
	show: (overlay: Overlay) => void;
	errors: string[];
};

function ValueField({
	row,
	field,
	change,
	validate,
}: {
	row: SetRow;
	field: "load" | "amount";
	change: LayoutProps["change"];
	validate: boolean;
}) {
	const [touched, setTouched] = useState(false);
	const label =
		field === "load" ? "Weight" : row.repUnit === "sec" ? "Time" : "Reps";
	const unit = field === "load" ? row.weightUnit : row.repUnit;
	const err =
		(touched || validate) && !row.done ? fieldError(row[field], field) : "";
	const id = `${row.id}-${field}`;
	return row.done ? (
		<span className="locked digits">
			<span className="sr-only">{label}: </span>
			{row[field]} <small>{unit}</small>
		</span>
	) : (
		<div className="metric-field">
			<label className="value-control">
				<span className="sr-only">
					{row.exercise} set {row.round} {label} ({unit})
				</span>
				<input
					type="text"
					inputMode={field === "load" ? "decimal" : "numeric"}
					value={row[field]}
					aria-invalid={Boolean(err)}
					aria-describedby={err ? `${id}-error` : undefined}
					onBlur={() => setTouched(true)}
					onChange={(event) => change(row.id, { [field]: event.target.value })}
				/>
				<span aria-hidden="true">{unit}</span>
			</label>
			{err && (
				<span className="error" id={`${id}-error`}>
					{err}
				</span>
			)}
		</div>
	);
}

function SetAction({
	row,
	props,
	big = false,
}: {
	row: SetRow;
	props: LayoutProps;
	big?: boolean;
}) {
	return row.repUnit === "sec" ? (
		<TimedAction
			row={row}
			clock={props.timed?.id === row.id ? props.timed.clock : undefined}
			start={() => props.startTimed(row)}
			complete={() => props.complete(row)}
			big={big}
		/>
	) : (
		<Completion row={row} onClick={() => props.complete(row)} big={big} />
	);
}

function GroupMenu({
	group,
	show,
}: {
	group: Group;
	show: LayoutProps["show"];
}) {
	return (
		<button
			type="button"
			className="control ghost icon"
			aria-label={`Tools for ${group.name}`}
			onClick={() => show({ type: "tools", group })}
		>
			<Ellipsis size={21} aria-hidden="true" />
		</button>
	);
}

function Previous({ row }: { row: SetRow }) {
	return row.previous ? (
		<span className="previous digits">
			<span>Previous</span> {row.previous}
		</span>
	) : null;
}

function VariantA(props: LayoutProps) {
	const [collapsed, setCollapsed] = useState<string[]>([]);
	return (
		<div className="cards">
			{props.groups.map((group, index) => {
				const closed = collapsed.includes(group.id);
				const logged = group.rows.filter((row) => row.done).length;
				return (
					<section
						className="exercise-card"
						key={group.id}
						aria-label={group.name}
					>
						<header className="group-header">
							<button
								type="button"
								className="group-heading"
								aria-expanded={!closed}
								aria-controls={`card-${group.id}`}
								onClick={() =>
									setCollapsed((items) =>
										closed
											? items.filter((id) => id !== group.id)
											: [...items, group.id],
									)
								}
							>
								<span
									className={`group-ordinal ${group.kind === "Superset" ? "tint-active" : ""}`}
									aria-hidden="true"
								>
									{group.kind === "Superset" ? (
										<Layers size={19} />
									) : (
										`0${index + 1}`
									)}
								</span>
								<span>
									<span className="group-name">{group.name}</span>
									<span className="group-subtitle">
										{group.kind} · {logged}/{group.rows.length} logged
									</span>
								</span>
								<ChevronDown
									className={closed ? "closed-chevron" : ""}
									size={16}
									aria-hidden="true"
								/>
							</button>
							<GroupMenu group={group} show={props.show} />
						</header>
						<div id={`card-${group.id}`} hidden={closed} className="card-rows">
							{group.rows.map((row) => (
								<div
									className={`card-row ${row.id === props.current ? "next" : ""} ${row.done ? "is-done" : ""}`}
									key={row.id}
								>
									{group.kind === "Superset" && (
										<p className="superset-name">
											Round {row.round} · {row.exercise}
										</p>
									)}
									<div className="set-no">
										<strong>{row.round}</strong>
										<small>
											{row.id === props.current
												? "Next"
												: row.type === "Warm-up"
													? "Warm-up"
													: ""}
										</small>
									</div>
									<ValueField
										row={row}
										field="load"
										change={props.change}
										validate={props.errors.includes(row.id)}
									/>
									<ValueField
										row={row}
										field="amount"
										change={props.change}
										validate={props.errors.includes(row.id)}
									/>
									<button
										type="button"
										className="control icon ghost details"
										aria-label={`Details for ${row.exercise} set ${row.round}`}
										onClick={() =>
											props.show({ type: "set", row, editFields: false })
										}
									>
										<Ellipsis size={19} aria-hidden="true" />
									</button>
									<SetAction row={row} props={props} />
									<Previous row={row} />
								</div>
							))}
						</div>
					</section>
				);
			})}
		</div>
	);
}

function VariantB(props: LayoutProps) {
	const [queue, setQueue] = useState(false);
	const rows = props.groups.flatMap((group) => group.rows);
	const index = Math.max(
		0,
		rows.findIndex((row) => row.id === (props.selected ?? props.current)),
	);
	const row = rows[index];
	if (!row) return null;
	const group = props.groups.find((item) =>
		item.rows.some((set) => set.id === row.id),
	);
	if (!group) return null;
	const choose = (id: string) => {
		props.select(id);
		setQueue(false);
	};
	return (
		<div className="focus-layout">
			<aside className="focus-queue">
				<button
					type="button"
					className="control queue-toggle"
					aria-expanded={queue}
					aria-controls="focus-queue-rows"
					onClick={() => setQueue(!queue)}
				>
					<List size={18} aria-hidden="true" /> Workout queue{" "}
					<ChevronDown size={16} aria-hidden="true" />
				</button>
				<div
					className={`queue-content ${queue ? "queue-open" : ""}`}
					id="focus-queue-rows"
				>
					<h2>Workout queue</h2>
					{props.groups.map((item) => (
						<div className="queue-group" key={item.id}>
							<strong>{item.name}</strong>
							{item.rows.map((set) => (
								<button
									type="button"
									className={`control queue-row ${row.id === set.id ? "tint-active" : "ghost"}`}
									key={set.id}
									onClick={() => choose(set.id)}
									aria-current={row.id === set.id ? "true" : undefined}
								>
									<span>
										{item.kind === "Superset"
											? `${set.round} · ${set.exercise}`
											: `Set ${set.round}`}
									</span>
									{set.done ? (
										<Check size={17} aria-label="Logged" />
									) : row.id === set.id ? (
										<span>Open</span>
									) : (
										<span aria-hidden="true">—</span>
									)}
								</button>
							))}
						</div>
					))}
				</div>
			</aside>
			<section className="focus-card exercise-card" aria-label="Focused set">
				<div className="focus-head">
					<span className={`status ${row.done ? "tint-done" : "tint-active"}`}>
						{row.done ? "Logged" : `${group.kind} · ${row.type}`}
					</span>
					<GroupMenu group={group} show={props.show} />
				</div>
				<h2>{row.exercise}</h2>
				<p className="focus-counter">
					{group.kind === "Superset" ? `${group.name} · Round` : "Set"}{" "}
					{row.round} <span aria-hidden="true">·</span> {index + 1} of{" "}
					{rows.length} in workout
				</p>
				<div className="focus-values" key={row.id}>
					<div>
						<span>Weight</span>
						<ValueField
							row={row}
							field="load"
							change={props.change}
							validate={props.errors.includes(row.id)}
						/>
					</div>
					<div>
						<span>{row.repUnit === "sec" ? "Time" : "Reps"}</span>
						<ValueField
							row={row}
							field="amount"
							change={props.change}
							validate={props.errors.includes(row.id)}
						/>
					</div>
				</div>
				<div className="focus-meta">
					<Previous row={row} />
					<button
						type="button"
						className="control ghost"
						onClick={() => props.show({ type: "set", row, editFields: false })}
					>
						Set details <Ellipsis size={16} aria-hidden="true" />
					</button>
				</div>
				<SetAction row={row} props={props} big />
				<div className="focus-step">
					<button
						type="button"
						className="control ghost"
						disabled={index === 0}
						onClick={() => choose(rows[index - 1].id)}
					>
						<ChevronLeft size={18} aria-hidden="true" /> Previous set
					</button>
					<button
						type="button"
						className="control ghost"
						disabled={index === rows.length - 1}
						onClick={() => choose(rows[index + 1].id)}
					>
						Next set <ChevronRight size={18} aria-hidden="true" />
					</button>
				</div>
			</section>
		</div>
	);
}

function VariantC(props: LayoutProps) {
	return (
		<div className="ledger exercise-card">
			<table>
				<thead>
					<tr>
						<th scope="col">Set</th>
						<th scope="col">Weight</th>
						<th scope="col">Reps / time</th>
						<th scope="col" className="desktop-col">
							Previous
						</th>
						<th scope="col">
							<span className="sr-only">Completion</span>
							<Check size={16} aria-hidden="true" />
						</th>
					</tr>
				</thead>
				{props.groups.map((group) => (
					<tbody key={group.id}>
						<tr className="ledger-group">
							<th colSpan={4} scope="rowgroup">
								{group.name}{" "}
								<span>
									{group.kind} · {group.rows.filter((row) => row.done).length}/
									{group.rows.length}
								</span>
							</th>
							<td>
								<GroupMenu group={group} show={props.show} />
							</td>
						</tr>
						{group.rows.map((row) => (
							<tr
								className={`${row.id === props.current ? "next" : ""} ${row.done ? "is-done" : ""}`}
								key={row.id}
							>
								<th scope="row">
									<button
										type="button"
										className="control ghost ledger-edit"
										aria-label={`Details for ${row.exercise} set ${row.round}`}
										onClick={() =>
											props.show({ type: "set", row, editFields: true })
										}
									>
										<span>
											<strong>
												{row.round}
												{row.id === props.current && <small> · Next</small>}
											</strong>
											<span>
												{group.kind === "Superset"
													? row.exercise
													: row.type === "Warm-up"
														? row.type
														: "Set details"}
											</span>
										</span>
									</button>
								</th>
								<td>
									<span className="desktop-value">
										<ValueField
											row={row}
											field="load"
											change={props.change}
											validate={props.errors.includes(row.id)}
										/>
									</span>
									<button
										type="button"
										className="control ghost mobile-value digits"
										aria-label={`Edit weight for ${row.exercise} set ${row.round}`}
										onClick={() =>
											props.show({ type: "set", row, editFields: true })
										}
									>
										{row.load || "—"} <small>{row.weightUnit}</small>
									</button>
								</td>
								<td>
									<span className="desktop-value">
										<ValueField
											row={row}
											field="amount"
											change={props.change}
											validate={props.errors.includes(row.id)}
										/>
									</span>
									<button
										type="button"
										className="control ghost mobile-value digits"
										aria-label={`Edit ${row.repUnit} for ${row.exercise} set ${row.round}`}
										onClick={() =>
											props.show({ type: "set", row, editFields: true })
										}
									>
										{row.amount || "—"} <small>{row.repUnit}</small>
									</button>
								</td>
								<td className="desktop-col">
									<span className="digits">{row.previous ?? "—"}</span>
								</td>
								<td>
									<SetAction row={row} props={props} />
								</td>
							</tr>
						))}
					</tbody>
				))}
			</table>
		</div>
	);
}

function App() {
	const [variant, setVariant] = useState(getVariant);
	const [groups, setGroups] = useState(sampleWorkout);
	const [started, setStarted] = useState(() => Date.now() - 1_117_000);
	const [overlay, show] = useState<Overlay>();
	const [page, setPage] = useState<Destination>();
	const [origin, setOrigin] = useState<Destination>("Dashboard");
	const [theme, setTheme] = useState("system");
	const [selected, select] = useState<string>();
	const [rest, setRest] = useState(idleClock);
	const [timed, setTimed] = useState<LayoutProps["timed"]>();
	const [notice, setNotice] = useState("");
	const [errors, setErrors] = useState<string[]>([]);
	const [ended, setEnded] = useState(false);
	const [notes, setNotes] = useState("Keep the pause on the bench sets.");
	const [dirty, setDirty] = useState(false);
	const trigger = useRef<HTMLElement | null>(null);
	const count = groups.reduce((total, group) => total + group.rows.length, 0);
	const logged = groups.reduce(
		(total, group) => total + group.rows.filter((row) => row.done).length,
		0,
	);
	const firstOpen = groups
		.flatMap((group) => group.rows)
		.find((row) => !row.done)?.id;

	useEffect(() => {
		document.documentElement.dataset.theme = theme;
	}, [theme]);
	useEffect(() => {
		const sync = () => setVariant(getVariant());
		window.addEventListener("popstate", sync);
		return () => window.removeEventListener("popstate", sync);
	}, []);
	useEffect(() => {
		const arrow = (event: KeyboardEvent) => {
			if (
				overlay ||
				event.altKey ||
				event.ctrlKey ||
				event.metaKey ||
				event.shiftKey ||
				(event.target instanceof HTMLElement &&
					(event.target.isContentEditable ||
						event.target.closest("input, select, textarea")))
			)
				return;
			if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
				event.preventDefault();
				setVariant(cycleVariant(event.key === "ArrowLeft" ? -1 : 1));
			}
		};
		window.addEventListener("keydown", arrow);
		return () => window.removeEventListener("keydown", arrow);
	}, [overlay]);

	function cycle(offset: number) {
		setVariant(cycleVariant(offset));
	}
	function open(next: Overlay) {
		if (!overlay) trigger.current = document.activeElement as HTMLElement;
		setDirty(false);
		show(next);
	}
	function close() {
		show(undefined);
		setDirty(false);
	}
	function navigate(to?: Destination) {
		setPage(to);
		document.querySelector(".prototype")?.scrollTo(0, 0);
		window.scrollTo(0, 0);
	}
	function change(id: string, patch: Partial<SetRow>) {
		setGroups((all) =>
			all.map((group) => ({
				...group,
				rows: group.rows.map((row) =>
					row.id === id ? { ...row, ...patch } : row,
				),
			})),
		);
	}
	function validate(row: SetRow) {
		if (!fieldError(row.load, "load") && !fieldError(row.amount, "amount"))
			return true;
		setErrors((items) => (items.includes(row.id) ? items : [...items, row.id]));
		setNotice(
			`Check weight and ${row.repUnit === "sec" ? "time" : "reps"} for ${row.exercise}, set ${row.round}. Set not logged.`,
		);
		if (variant === "C" && window.matchMedia("(max-width: 719px)").matches)
			open({ type: "set", row, editFields: true });
		return false;
	}
	function complete(row: SetRow) {
		if (!row.done && !validate(row)) return;
		if (timed?.id === row.id) setTimed(undefined);
		change(row.id, { done: !row.done });
		setNotice(
			`${row.exercise}, set ${row.round}: ${row.done ? "marked not logged" : "logged"}.`,
		);
		if (row.done) return;
		if (row.rest > 0) setRest(startClock(row.rest));
		if (variant === "B") {
			const rows = groups.flatMap((group) => group.rows);
			const index = rows.findIndex((item) => item.id === row.id);
			select(
				rows.slice(index + 1).find((item) => !item.done)?.id ??
					rows.find((item) => item.id !== row.id && !item.done)?.id ??
					row.id,
			);
		}
	}
	function addSet(group: Group) {
		const last = group.rows.at(-1);
		if (!last) return;
		const source =
			group.kind === "Superset"
				? group.rows.filter((row) => row.round === last.round)
				: [last];
		setGroups((all) =>
			all.map((item) =>
				item.id === group.id
					? {
							...item,
							rows: [
								...item.rows,
								...source.map((row) => ({
									...row,
									id: `${row.id}+`,
									round: last.round + 1,
									done: false,
									previous: undefined,
								})),
							],
						}
					: item,
			),
		);
		setNotice(group.kind === "Superset" ? "Round added." : "Set added.");
		close();
	}
	function reset() {
		setGroups(sampleWorkout());
		setStarted(Date.now() - 1_117_000);
		select(undefined);
		setRest(idleClock);
		setEnded(false);
		setTimed(undefined);
		setErrors([]);
		setNotes("Keep the pause on the bench sets.");
		setNotice("Sample workout reset.");
		setOrigin("Dashboard");
		navigate();
		close();
	}
	const props: LayoutProps = {
		groups,
		current: firstOpen,
		selected,
		select,
		change,
		complete,
		timed,
		startTimed: (row) => {
			if (!validate(row)) return;
			if (timed?.id !== row.id)
				setTimed({ id: row.id, clock: startClock(Number(row.amount)) });
			open({ type: "timed", row });
		},
		show: open,
		errors,
	};

	const resume = () => {
		setOrigin(page ?? "Dashboard");
		navigate();
	};
	const title = overlay
		? {
				rest: "Rest timer",
				finish: "Finish workout",
				account: "Account & appearance",
				notes: "Workout notes",
				tools: "Exercise tools",
				bulk: "Bulk edit sets",
				plates: "Plate calculator",
				set: "Set details",
				timed: "Set timer",
			}[overlay.type]
		: "";
	const main = !page && !ended;
	return (
		<div
			className={main ? `prototype variant-${variant}` : "prototype outside"}
		>
			<header className={`shell ${main ? "logging-shell" : ""}`}>
				<div className="shell-inner">
					<button
						type="button"
						className="control ghost wordmark"
						onClick={() => navigate("Dashboard")}
					>
						<Dumbbell size={22} aria-hidden="true" /> OpenFit
					</button>
					<nav className="desktop-nav" aria-label="Primary navigation">
						{destinations.map((name) => (
							<button
								type="button"
								className={`control ghost ${page === name ? "tint-active" : ""}`}
								aria-current={page === name ? "page" : undefined}
								key={name}
								onClick={() => navigate(name)}
							>
								{name}
							</button>
						))}
					</nav>
					<div className="shell-account">
						{!main && !ended && (
							<button
								type="button"
								className="control primary desktop-resume"
								onClick={resume}
							>
								<Play size={17} aria-hidden="true" /> Resume workout
							</button>
						)}
						<span className="prototype-tag">PROTOTYPE</span>
						<button
							type="button"
							className="control avatar"
							onClick={() => open({ type: "account" })}
							aria-label="Account and theme"
						>
							OF
						</button>
					</div>
				</div>
			</header>

			{main ? (
				<>
					<main className="frame">
						<div className="crumb">
							<button
								type="button"
								className="control ghost back"
								onClick={() => navigate(origin)}
							>
								<ArrowLeft aria-hidden="true" size={18} /> Back to {origin}
							</button>
							<button
								type="button"
								className="control ghost"
								onClick={() => open({ type: "notes" })}
							>
								Notes <Ellipsis size={18} aria-hidden="true" />
							</button>
						</div>
						<header className="workout-heading">
							<div>
								<span className="status tint-active">
									<span className="status-dot" aria-hidden="true" /> In progress
								</span>
								<h1>Upper body A</h1>
							</div>
							<div className="overview">
								<div className="duration">
									<Clock size={16} aria-hidden="true" /> <span>Elapsed</span>{" "}
									<strong>
										<Elapsed started={started} />
									</strong>
								</div>
								<div className="set-progress">
									<span>Sets logged</span>{" "}
									<strong className="digits">
										{logged}/{count}
									</strong>
									<progress
										aria-label="Sets logged"
										value={logged}
										max={count}
									/>
								</div>
							</div>
						</header>
						<div className="section-line">
							<h2>
								{variant === "C"
									? "Workout ledger"
									: variant === "B"
										? "Set focus"
										: "Exercises"}
							</h2>
							<span>{groups.length} exercise groups</span>
						</div>
						{variant === "A" ? (
							<VariantA {...props} />
						) : variant === "B" ? (
							<VariantB {...props} />
						) : (
							<VariantC {...props} />
						)}
						<p
							className={`feedback ${notice.includes("not logged.") && notice.startsWith("Check") ? "error" : ""}`}
							role="status"
						>
							{notice}
						</p>
					</main>
					<section className="dock" aria-label="Workout controls">
						<div className="dock-inner">
							<span className="dock-count digits">
								{logged}/{count} <span>sets</span>
							</span>
							<RestBadge clock={rest} onClick={() => open({ type: "rest" })} />
							<button
								type="button"
								className="control finish-trigger"
								onClick={() => open({ type: "finish" })}
							>
								Finish <ArrowRight size={17} aria-hidden="true" />
							</button>
						</div>
					</section>
				</>
			) : (
				<>
					<main className="frame outside-frame">
						<span className="status tint-active">Shell preview</span>
						<h1 tabIndex={-1}>{page ?? "Logs"}</h1>
						<p>
							{ended
								? "Workout saved in this prototype. You are now in Logs."
								: "The workout is still running. Try browsing another destination, then resume."}
						</p>
						<button type="button" className="control" onClick={reset}>
							<RotateCcw size={18} aria-hidden="true" /> Reset sample workout
						</button>
					</main>
					<div className="outside-dock">
						{!ended && (
							<button
								type="button"
								className="control primary resume"
								onClick={resume}
							>
								<Play size={17} aria-hidden="true" /> Resume workout
							</button>
						)}
						<nav className="mobile-nav" aria-label="Primary navigation">
							{destinations.map((name) => (
								<button
									type="button"
									className={`control ghost ${page === name ? "tint-active" : ""}`}
									key={name}
									aria-current={page === name ? "page" : undefined}
									onClick={() => navigate(name)}
								>
									{name}
								</button>
							))}
						</nav>
					</div>
				</>
			)}

			{import.meta.env.DEV && (
				<nav className="switcher" aria-label="Prototype variant switcher">
					<button
						type="button"
						className="control icon"
						onClick={() => cycle(-1)}
						aria-label="Previous prototype variant"
					>
						<ChevronLeft size={19} aria-hidden="true" />
					</button>
					<span aria-live="polite">
						{variant} <span>·</span> {names[variant]}
					</span>
					<button
						type="button"
						className="control icon"
						onClick={() => cycle(1)}
						aria-label="Next prototype variant"
					>
						<ChevronRight size={19} aria-hidden="true" />
					</button>
				</nav>
			)}

			<Dialog.Root
				open={Boolean(overlay)}
				onOpenChange={(value) => {
					if (!value && !dirty) close();
				}}
			>
				{overlay && (
					<Dialog.Portal forceMount>
						<Dialog.Overlay className="scrim" />
						<Dialog.Content
							className={`panel panel-${overlay.type}`}
							onCloseAutoFocus={(event) => {
								event.preventDefault();
								if (trigger.current?.isConnected) trigger.current.focus();
								else
									document
										.querySelector<HTMLElement>(
											"main h1[tabindex], main button",
										)
										?.focus();
							}}
							onEscapeKeyDown={(event) => {
								if (dirty) event.preventDefault();
							}}
							onPointerDownOutside={(event) => {
								if (dirty) event.preventDefault();
							}}
						>
							<div className="panel-head">
								<Dialog.Title>{title}</Dialog.Title>
								<button
									type="button"
									className="control ghost icon"
									onClick={close}
									aria-label={dirty ? "Cancel edits" : "Close panel"}
								>
									<X aria-hidden="true" size={21} />
								</button>
							</div>
							<Dialog.Description className="sr-only">
								{title} · sample workout
							</Dialog.Description>
							{overlay.type === "rest" && (
								<RestControls clock={rest} change={setRest} close={close} />
							)}
							{overlay.type === "timed" && timed && (
								<RestControls
									clock={timed.clock}
									change={(clock) => setTimed({ id: overlay.row.id, clock })}
									close={close}
									complete={() => {
										complete(overlay.row);
										close();
									}}
								/>
							)}
							{overlay.type === "plates" && (
								<PlatesForm
									row={
										overlay.group.rows.find((row) => !row.done) ??
										overlay.group.rows[0]
									}
								/>
							)}
							{overlay.type === "tools" && (
								<div className="panel-body tool-list">
									<p>{overlay.group.name}</p>
									<button
										type="button"
										className="control"
										onClick={() => addSet(overlay.group)}
									>
										<Plus size={18} aria-hidden="true" />{" "}
										{overlay.group.kind === "Superset"
											? "Add round"
											: "Add set"}
									</button>
									<button
										type="button"
										className="control"
										onClick={() => open({ type: "bulk", group: overlay.group })}
									>
										<List size={18} aria-hidden="true" /> Bulk edit sets
									</button>
									<button
										type="button"
										className="control"
										onClick={() =>
											open({ type: "plates", group: overlay.group })
										}
									>
										<Calculator size={18} aria-hidden="true" /> Plate calculator
									</button>
								</div>
							)}
							{overlay.type === "bulk" && (
								<BulkForm
									group={overlay.group}
									close={close}
									dirty={() => setDirty(true)}
									save={(patch) => {
										setGroups((all) =>
											all.map((item) =>
												item.id === overlay.group.id
													? {
															...item,
															rows: item.rows.map((row) => ({
																...row,
																...patch,
															})),
														}
													: item,
											),
										);
										setNotice(
											`Updated ${overlay.group.rows.length} sets in ${overlay.group.name}.`,
										);
										close();
									}}
								/>
							)}
							{overlay.type === "set" && (
								<SetForm
									row={overlay.row}
									editFields={overlay.editFields}
									dirty={() => setDirty(true)}
									close={close}
									save={(patch) => {
										change(overlay.row.id, patch);
										close();
									}}
								/>
							)}
							{overlay.type === "finish" && (
								<FinishForm
									groups={groups}
									count={count}
									logged={logged}
									elapsed={duration(
										Math.max(0, Math.floor((Date.now() - started) / 1000)),
										true,
									)}
									notes={notes}
									dirty={() => setDirty(true)}
									close={close}
									finish={(value) => {
										setNotes(value);
										setEnded(true);
										setRest(idleClock);
										setTimed(undefined);
										close();
										navigate("Logs");
									}}
								/>
							)}
							{overlay.type === "notes" && (
								<form
									onSubmit={(event: FormEvent<HTMLFormElement>) => {
										event.preventDefault();
										setNotes(
											String(new FormData(event.currentTarget).get("notes")),
										);
										close();
									}}
								>
									<div className="panel-body">
										<label className="stack">
											Session notes
											<textarea
												name="notes"
												defaultValue={notes}
												rows={3}
												onChange={() => setDirty(true)}
											/>
										</label>
									</div>
									<div className="panel-actions">
										<button type="button" className="control" onClick={close}>
											Cancel
										</button>
										<button type="submit" className="control primary">
											Save notes
										</button>
									</div>
								</form>
							)}
							{overlay.type === "account" && (
								<div className="panel-body">
									<label className="stack">
										Appearance
										<select
											value={theme}
											onChange={(event) => setTheme(event.target.value)}
										>
											<option value="system">System</option>
											<option value="light">Light</option>
											<option value="dark">Dark</option>
										</select>
									</label>
									<button type="button" className="control" onClick={reset}>
										<RotateCcw size={17} aria-hidden="true" /> Reset sample
										workout
									</button>
								</div>
							)}
						</Dialog.Content>
					</Dialog.Portal>
				)}
			</Dialog.Root>
		</div>
	);
}

const app = document.getElementById("app");
if (app) createRoot(app).render(<App />);
