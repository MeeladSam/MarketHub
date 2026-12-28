# MarketHub Final Database Schema

Validated against MySQL 8.0.46 with migrations through 016.

## Files

- markethub-final-ddl.sql: initialized application schema.
- markethub-final-erd.pdf: physical ERD.
- markethub-final-erd.svg: zoomable physical ERD.
- markethub-final-erd.dot: editable Graphviz source.
- schema-metadata.json: extracted schema metadata.
- SHA256SUMS: artifact integrity checksums.

## Restore

Import into a new, empty MySQL database using an authorized
schema administrator. Match the source database character set
and collation.

The DDL includes the required events_sync_state singleton.
The scheduled synchronization event is disabled by default.

This is a schema artifact, not a production data backup or
an upgrade script for an existing populated database.

Runtime users, grants, credentials and production data
must be configured separately.

The ERD represents physical foreign keys, not every logical
relationship enforced by application code.
