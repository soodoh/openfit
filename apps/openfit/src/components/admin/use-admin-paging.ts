import { useState } from "react";
import type { AdminPaginationParams } from "@/lib/types";

export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

export type AdminPaging = {
	search: string;
	page: number;
	pageSize: number;
	/** Query parameters for the paginated admin hooks. */
	params: AdminPaginationParams;
	setSearch: (search: string) => void;
	setPage: (page: number) => void;
	setPageSize: (pageSize: number) => void;
};

/** Search and page-size changes return to the first page. */
export function useAdminPaging(): AdminPaging {
	const [search, setSearchValue] = useState("");
	const [page, setPage] = useState(1);
	const [pageSize, setPageSizeValue] = useState<number>(PAGE_SIZE_OPTIONS[0]);
	return {
		search,
		page,
		pageSize,
		params: { page, pageSize, search: search || undefined },
		setSearch: (value) => {
			setSearchValue(value);
			setPage(1);
		},
		setPage,
		setPageSize: (value) => {
			setPageSizeValue(value);
			setPage(1);
		},
	};
}
