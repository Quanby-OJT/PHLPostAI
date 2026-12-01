-- ADM-4: audit_log is append-only (Tech Plan §6; TICKETS ADM-4: the database refuses change or delete of an Audit Entry).
-- The template's trigger (audit_log_no_update_delete) covers UPDATE and DELETE only. TRUNCATE removes every row
-- without firing row triggers, so it needs its own statement-level trigger. The same function raises the same error.
CREATE TRIGGER "audit_log_no_truncate"
BEFORE TRUNCATE ON "audit_log"
FOR EACH STATEMENT EXECUTE FUNCTION audit_log_block_mutation();
