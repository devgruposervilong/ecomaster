CREATE TABLE `warehouses` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`code` text,
	`description` text,
	`status` text DEFAULT 'active' NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT "warehouses_name_not_empty" CHECK(length(trim("warehouses"."name")) > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `warehouses_name_uq` ON `warehouses` (`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `warehouses_code_uq` ON `warehouses` (`code`);--> statement-breakpoint
CREATE INDEX `warehouses_status_idx` ON `warehouses` (`status`);--> statement-breakpoint
CREATE TABLE `inventory_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`warehouse_id` text NOT NULL,
	`product_id` text NOT NULL,
	`type` text NOT NULL,
	`quantity` integer NOT NULL,
	`balance_after` integer NOT NULL,
	`reference_type` text DEFAULT 'manual' NOT NULL,
	`reference_id` text,
	`partner_id` text,
	`partner_name` text,
	`note` text,
	`created_by` text,
	`created_by_name` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`warehouse_id`) REFERENCES `warehouses`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`partner_id`) REFERENCES `partners`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "inventory_movements_quantity_not_zero" CHECK("inventory_movements"."quantity" <> 0)
);
--> statement-breakpoint
CREATE INDEX `inventory_movements_warehouse_created_idx` ON `inventory_movements` (`warehouse_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `inventory_movements_product_created_idx` ON `inventory_movements` (`product_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `inventory_movements_reference_idx` ON `inventory_movements` (`reference_id`);--> statement-breakpoint
CREATE INDEX `inventory_movements_partner_idx` ON `inventory_movements` (`partner_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `inventory_movements_type_idx` ON `inventory_movements` (`type`);--> statement-breakpoint
CREATE TABLE `inventory_stock` (
	`id` text PRIMARY KEY NOT NULL,
	`warehouse_id` text NOT NULL,
	`product_id` text NOT NULL,
	`quantity` integer DEFAULT 0 NOT NULL,
	`min_quantity` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`warehouse_id`) REFERENCES `warehouses`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "inventory_stock_quantity_non_negative" CHECK("inventory_stock"."quantity" >= 0),
	CONSTRAINT "inventory_stock_min_non_negative" CHECK("inventory_stock"."min_quantity" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `inventory_stock_warehouse_product_uq` ON `inventory_stock` (`warehouse_id`,`product_id`);--> statement-breakpoint
CREATE INDEX `inventory_stock_warehouse_idx` ON `inventory_stock` (`warehouse_id`);--> statement-breakpoint
CREATE INDEX `inventory_stock_product_idx` ON `inventory_stock` (`product_id`);--> statement-breakpoint
ALTER TABLE `sales` ADD `seller_id` text REFERENCES user(id);--> statement-breakpoint
ALTER TABLE `sales` ADD `seller_name` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `sales` ADD `warehouse_id` text REFERENCES warehouses(id);--> statement-breakpoint
ALTER TABLE `sales` ADD `warehouse_name` text;--> statement-breakpoint
CREATE INDEX `sales_seller_idx` ON `sales` (`seller_id`,`sold_at`);--> statement-breakpoint
CREATE INDEX `sales_warehouse_idx` ON `sales` (`warehouse_id`,`sold_at`);--> statement-breakpoint
INSERT INTO `warehouses` (`id`, `name`, `code`, `description`, `status`, `is_default`, `created_at`, `updated_at`)
VALUES ('wh-principal', 'Almacen principal', 'PRINCIPAL', 'Almacen por defecto para ventas e inventario.', 'active', 1, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer));--> statement-breakpoint
UPDATE `sales` SET `seller_name` = `created_by_name` WHERE `seller_name` = '';
