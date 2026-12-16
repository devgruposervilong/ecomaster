ALTER TABLE `sales` ADD `customer_type` text DEFAULT 'final_consumer' NOT NULL;--> statement-breakpoint
ALTER TABLE `sales` ADD `customer_name` text DEFAULT 'Consumidor final' NOT NULL;--> statement-breakpoint
UPDATE `sales`
SET `customer_type` = 'employee',
    `customer_name` = (
      SELECT `partners`.`name` FROM `partners` WHERE `partners`.`id` = `sales`.`partner_id`
    )
WHERE EXISTS (
  SELECT 1 FROM `partners`
  WHERE `partners`.`id` = `sales`.`partner_id`
    AND `partners`.`client_type_id` = 'empleado'
);
