CREATE TABLE `client_types` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
INSERT INTO `client_types` (`id`, `name`, `description`, `sort_order`) VALUES
	('comercial', 'Aliado comercial', 'Cliente de canal con mercancía bajo consignación.', 1),
	('empleado', 'Empleado', 'Colaborador con canal de precios especial y acceso al portal de ventas.', 2),
	('evento', 'Evento', 'Cliente global para registrar y etiquetar las ventas de eventos.', 3);
--> statement-breakpoint
CREATE TABLE `employee_access_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`partner_id` text NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`last_used_at` integer,
	`ip_address` text,
	`user_agent` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`partner_id`) REFERENCES `partners`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `employee_access_sessions_token_hash_unique` ON `employee_access_sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `employee_access_sessions_partner_idx` ON `employee_access_sessions` (`partner_id`);--> statement-breakpoint
CREATE INDEX `employee_access_sessions_user_idx` ON `employee_access_sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `employee_access_sessions_expires_idx` ON `employee_access_sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`starts_at` integer,
	`ends_at` integer,
	`notes` text,
	`created_by` text,
	`created_by_name` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `events_status_start_idx` ON `events` (`status`,`starts_at`);--> statement-breakpoint
CREATE INDEX `events_name_idx` ON `events` (`name`);--> statement-breakpoint
ALTER TABLE `partners` ADD `document_id` text;--> statement-breakpoint
ALTER TABLE `partners` ADD `client_type_id` text DEFAULT 'comercial' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `partners_client_type_document_uq` ON `partners` (`client_type_id`,`document_id`);--> statement-breakpoint
CREATE INDEX `partners_client_type_idx` ON `partners` (`client_type_id`);--> statement-breakpoint
-- D1 no permite agregar una columna con REFERENCES y un DEFAULT distinto de
-- NULL sobre una tabla existente. Los triggers mantienen la integridad del
-- tipo de cliente sin reconstruir `partners` (y sin disparar los ON DELETE de
-- las tablas que la referencian).
CREATE TRIGGER `partners_client_type_valid_insert`
BEFORE INSERT ON `partners`
WHEN NOT EXISTS (SELECT 1 FROM `client_types` WHERE `id` = NEW.`client_type_id`)
BEGIN
	SELECT RAISE(ABORT, 'invalid client type');
END;--> statement-breakpoint
CREATE TRIGGER `partners_client_type_valid_update`
BEFORE UPDATE OF `client_type_id` ON `partners`
WHEN NOT EXISTS (SELECT 1 FROM `client_types` WHERE `id` = NEW.`client_type_id`)
BEGIN
	SELECT RAISE(ABORT, 'invalid client type');
END;--> statement-breakpoint
CREATE TRIGGER `client_types_in_use_delete`
BEFORE DELETE ON `client_types`
WHEN EXISTS (SELECT 1 FROM `partners` WHERE `client_type_id` = OLD.`id`)
BEGIN
	SELECT RAISE(ABORT, 'client type in use');
END;--> statement-breakpoint
ALTER TABLE `sales` ADD `event_id` text REFERENCES events(id);--> statement-breakpoint
ALTER TABLE `sales` ADD `event_name` text;--> statement-breakpoint
CREATE INDEX `sales_event_idx` ON `sales` (`event_id`,`sold_at`);