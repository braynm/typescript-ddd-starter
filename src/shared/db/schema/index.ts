// Every table and enum, one file per module, named after the module. drizzle.config.ts and relations.ts read this.
// A module imports its own file, such as @/shared/db/schema/order, never this one (eslint.config.js).
// A module's tables refer to no other module's tables: order_lines keeps a sku and a price, not a product id.
export * from './catalog'
export * from './order'
