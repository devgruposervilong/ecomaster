PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_inventory_stock` (
	`id` text PRIMARY KEY NOT NULL,
	`warehouse_id` text NOT NULL,
	`product_id` text NOT NULL,
	`quantity` integer DEFAULT 0 NOT NULL,
	`min_quantity` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`warehouse_id`) REFERENCES `warehouses`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "inventory_stock_min_non_negative" CHECK("__new_inventory_stock"."min_quantity" >= 0)
);
--> statement-breakpoint
INSERT INTO `__new_inventory_stock`("id", "warehouse_id", "product_id", "quantity", "min_quantity", "created_at", "updated_at") SELECT "id", "warehouse_id", "product_id", "quantity", "min_quantity", "created_at", "updated_at" FROM `inventory_stock`;--> statement-breakpoint
DROP TABLE `inventory_stock`;--> statement-breakpoint
ALTER TABLE `__new_inventory_stock` RENAME TO `inventory_stock`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `inventory_stock_warehouse_product_uq` ON `inventory_stock` (`warehouse_id`,`product_id`);--> statement-breakpoint
CREATE INDEX `inventory_stock_warehouse_idx` ON `inventory_stock` (`warehouse_id`);--> statement-breakpoint
CREATE INDEX `inventory_stock_product_idx` ON `inventory_stock` (`product_id`);--> statement-breakpoint
ALTER TABLE `partners` ADD `default_warehouse_id` text DEFAULT 'wh-principal' NOT NULL;--> statement-breakpoint
CREATE INDEX `partners_default_warehouse_idx` ON `partners` (`default_warehouse_id`);--> statement-breakpoint
ALTER TABLE `warehouses` ADD `allow_negative_stock` integer DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE `warehouses` SET `allow_negative_stock` = 1 WHERE `id` = 'wh-principal' OR `is_default` = 1;