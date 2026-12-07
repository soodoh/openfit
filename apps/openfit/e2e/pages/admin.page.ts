import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { BasePage } from "./base.page";

/**
 * Page object for Admin: Shared Entities and Users, each a collection region with a
 * search, rows per page, results and page navigation. Locators use accessible names.
 */
export class AdminPage extends BasePage {
	readonly heading: Locator;
	readonly sharedEntitiesTab: Locator;
	readonly usersTab: Locator;
	/** Desktop sidebar of collections. */
	readonly collectionTabs: Locator;
	/** Narrow-screen collection picker. */
	readonly collectionPicker: Locator;
	constructor(page: Page) {
		super(page);
		this.heading = page.getByRole("heading", {
			name: "Admin",
			exact: true,
			level: 1,
		});
		this.sharedEntitiesTab = page.getByRole("tab", { name: "Shared Entities" });
		this.usersTab = page.getByRole("tab", { name: "Users", exact: true });
		this.collectionTabs = page.getByRole("tablist", {
			name: "Shared entity types",
		});
		this.collectionPicker = page.getByRole("combobox", { name: "Collection" });
	}

	async goto(): Promise<void> {
		await this.navigateTo("/admin");
		await expect(this.heading).toBeVisible();
	}

	/** The collection region named by its heading, such as "Equipment". */
	collection(title: string): Locator {
		return this.page.getByRole("region", { name: title, exact: true });
	}

	search(title: string): Locator {
		return this.collection(title).getByRole("searchbox", {
			name: `Search ${title.toLowerCase()}`,
		});
	}

	pages(title: string): Locator {
		return this.page.getByRole("navigation", { name: `${title} pages` });
	}

	/** Table row (desktop) or list item (touch) that names the record. */
	record(title: string, name: string): Locator {
		const region = this.collection(title);
		return region
			.getByRole("row")
			.filter({ has: this.page.getByRole("rowheader", { name, exact: true }) })
			.or(
				region
					.getByRole("listitem")
					.filter({ has: this.page.getByText(name, { exact: true }) }),
			);
	}

	/** Choose a shared collection from the sidebar or the narrow picker. */
	async openCollection(label: string): Promise<void> {
		if (await this.collectionPicker.isVisible()) {
			await this.collectionPicker.click();
			await this.page.getByRole("option", { name: label, exact: true }).click();
		} else {
			await this.collectionTabs
				.getByRole("tab", { name: label, exact: true })
				.click();
		}
	}
}
