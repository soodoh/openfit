import { Loader2, Plus, Search } from "lucide-react";
import {
	type ReactNode,
	type RefObject,
	useEffect,
	useId,
	useRef,
} from "react";
import { badgeVariants } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Pagination } from "@/components/ui/Pagination";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/Select";
import { useQueryRetry, type ViewQuery } from "@/hooks/use-inline-retry";
import type { PaginatedResponse } from "@/lib/types";
import { type AdminPaging, PAGE_SIZE_OPTIONS } from "./use-admin-paging";

export type AdminColumn<T> = {
	header: string;
	/** Return null for a missing value: "—" in the table, omitted from touch rows. */
	cell: (item: T) => ReactNode;
};

type AdminCollectionProps<T extends { id: string }> = {
	/** Plural collection name, such as "Exercises" or "Muscle Groups". */
	title: string;
	description: string;
	headingRef: RefObject<HTMLHeadingElement | null>;
	add?: { label: string; onAdd: (trigger: HTMLElement) => void };
	query: ViewQuery<PaginatedResponse<T>>;
	paging: AdminPaging;
	nameHeader: "Name" | "Email";
	getName: (item: T) => string;
	/** A `NameBadge` or more after the name. */
	renderNameBadge?: (item: T) => ReactNode;
	columns?: Array<AdminColumn<T>>;
	renderActions: (item: T) => ReactNode;
};

/** One Admin collection: a compact table on wider screens and divided rows on phones. */
export function AdminCollection<T extends { id: string }>({
	title,
	description,
	headingRef,
	add,
	query,
	paging,
	nameHeader,
	getName,
	renderNameBadge,
	columns = [],
	renderActions,
}: AdminCollectionProps<T>) {
	const id = useId();
	const searchRef = useRef<HTMLInputElement>(null);
	const plural = title.toLowerCase();
	const items = query.data?.items ?? [];
	const total = query.data?.total ?? 0;
	const totalPages = Math.max(1, Math.ceil(total / paging.pageSize));
	const startIndex = total === 0 ? 0 : (paging.page - 1) * paging.pageSize + 1;
	const endIndex = Math.min(paging.page * paging.pageSize, total);
	const search = paging.search.trim();
	const { page, setPage } = paging;
	const lastPage = query.data ? totalPages : undefined;
	// A deletion can empty the last page; show the new last page instead.
	useEffect(() => {
		if (lastPage !== undefined && page > lastPage) setPage(lastPage);
	}, [lastPage, page, setPage]);
	const errorRetry = useQueryRetry(query, {
		focusRef: searchRef,
		reportFailedRefetch: true,
		// Another search or page is another request
		resetKey: JSON.stringify(paging.params),
	});

	let body: ReactNode;
	if (errorRetry.shown) {
		body = (
			<Status>
				<InlineFeedback
					error
					message={`Couldn’t load ${plural}. Your search is unchanged.`}
					action={
						<Button
							ref={errorRetry.retryRef}
							variant="outline"
							size="sm"
							className="mt-2"
							aria-disabled={errorRetry.busy}
							onClick={() => void errorRetry.retry()}
						>
							Retry
						</Button>
					}
				/>
			</Status>
		);
	} else if (query.isPending) {
		body = (
			<Status>
				<p role="status" className="flex items-center justify-center gap-2">
					<Loader2 aria-hidden="true" className="size-4 animate-spin" />
					Loading {plural}…
				</p>
			</Status>
		);
	} else if (items.length === 0 && search) {
		body = (
			<Status>
				<p>
					No {plural} match “{search}”.
				</p>
				<Button
					variant="outline"
					size="sm"
					className="mt-3"
					onClick={() => {
						paging.setSearch("");
						searchRef.current?.focus();
					}}
				>
					Clear search
				</Button>
			</Status>
		);
	} else if (items.length === 0) {
		body = (
			<Status>
				<p>No {plural} yet.</p>
			</Status>
		);
	} else {
		body = (
			<>
				<table className="hidden w-full border-collapse text-sm md:table">
					<caption className="sr-only">{title}</caption>
					<thead className="bg-muted text-xs text-muted-foreground">
						<tr>
							<th scope="col" className="px-4 py-2 text-start font-semibold">
								{nameHeader}
							</th>
							{columns.map((column) => (
								<th
									key={column.header}
									scope="col"
									className="px-3 py-2 text-start font-semibold"
								>
									{column.header}
								</th>
							))}
							<th scope="col" className="w-px px-4 py-2 text-end font-semibold">
								Actions
							</th>
						</tr>
					</thead>
					<tbody>
						{items.map((item) => (
							<tr key={item.id} className="border-t">
								<th
									scope="row"
									className="px-4 py-1 text-start font-semibold [overflow-wrap:anywhere]"
								>
									{getName(item)}
									{renderNameBadge?.(item)}
								</th>
								{columns.map((column) => (
									<td
										key={column.header}
										className="px-3 py-1 text-muted-foreground [overflow-wrap:anywhere]"
									>
										{column.cell(item) ?? "—"}
									</td>
								))}
								<td className="whitespace-nowrap px-4 py-1">
									{renderActions(item)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
				<ul aria-label={title} className="md:hidden">
					{items.map((item) => {
						const details = columns
							.map((column) => ({ column, value: column.cell(item) }))
							.filter(({ value }) => value !== null);
						return (
							<li
								key={item.id}
								className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1 border-t px-4 py-2"
							>
								<span className="self-center font-semibold [overflow-wrap:anywhere]">
									{getName(item)}
									{renderNameBadge?.(item)}
								</span>
								{renderActions(item)}
								{details.length > 0 && (
									<dl className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">
										{details.map(({ column, value }) => (
											<div key={column.header} className="flex min-w-0 gap-1">
												<dt className="sr-only">{column.header}</dt>
												<dd>{value}</dd>
											</div>
										))}
									</dl>
								)}
							</li>
						);
					})}
				</ul>
			</>
		);
	}

	return (
		<section
			aria-labelledby={`${id}-heading`}
			className="min-w-0 rounded-card border bg-card"
		>
			<header className="flex flex-wrap items-start justify-between gap-3 p-4">
				<div className="min-w-0">
					<h2
						ref={headingRef}
						id={`${id}-heading`}
						tabIndex={-1}
						className="tempo-focus text-lg font-semibold sm:text-xl"
					>
						{title}
					</h2>
					<p className="text-sm text-muted-foreground">{description}</p>
				</div>
				{add && (
					<Button size="sm" onClick={(event) => add.onAdd(event.currentTarget)}>
						<Plus aria-hidden="true" />
						{add.label}
					</Button>
				)}
			</header>
			<div className="flex flex-wrap items-end gap-3 px-4 pb-3">
				<div className="min-w-0 grow basis-56 sm:max-w-sm">
					<Label htmlFor={`${id}-search`}>Search {plural}</Label>
					<div className="relative mt-1">
						<Search
							aria-hidden="true"
							className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
						/>
						<Input
							ref={searchRef}
							id={`${id}-search`}
							type="search"
							value={paging.search}
							onChange={(event) => paging.setSearch(event.target.value)}
							className="ps-9"
						/>
					</div>
				</div>
				<div>
					<Label htmlFor={`${id}-size`}>Rows per page</Label>
					<Select
						value={String(paging.pageSize)}
						onValueChange={(value) => paging.setPageSize(Number(value))}
					>
						<SelectTrigger
							id={`${id}-size`}
							className="tempo-numeric mt-1 w-24"
						>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{PAGE_SIZE_OPTIONS.map((size) => (
								<SelectItem key={size} value={String(size)}>
									{size}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</div>
			{body}
			{!errorRetry.shown && total > 0 && (
				<div className="border-t px-4 py-3">
					<Pagination
						label={`${title} pages`}
						currentPage={paging.page}
						totalPages={totalPages}
						startIndex={startIndex}
						endIndex={endIndex}
						totalItems={total}
						onPageChange={(page) =>
							paging.setPage(Math.min(Math.max(page, 1), totalPages))
						}
					/>
				</div>
			)}
		</section>
	);
}

/** A short state of the record, after its name. */
export function NameBadge({ children }: { children: ReactNode }) {
	return (
		<span
			className={badgeVariants({
				variant: "outline",
				className: "ms-2 px-2 py-0",
			})}
		>
			{children}
		</span>
	);
}

function Status({ children }: { children: ReactNode }) {
	return (
		<div className="border-t px-4 py-8 text-center text-sm text-muted-foreground">
			{children}
		</div>
	);
}

export default AdminCollection;
