-- Invoice / credit note numbering
CREATE SEQUENCE IF NOT EXISTS invoice_number_seq START 1001;
CREATE SEQUENCE IF NOT EXISTS credit_note_seq START 101;

-- One active seat per child per occurrence (data integrity, section 26)
CREATE UNIQUE INDEX IF NOT EXISTS booking_one_active_seat_per_child
  ON "Booking" ("occurrenceId", "learnerId")
  WHERE status IN ('HELD', 'CONFIRMED', 'COMPLETED');

-- Hard cap of 4 child seats per occurrence (SCH-03). Locks the occurrence row so
-- concurrent inserts serialise; enforced even if application code is bypassed.
CREATE OR REPLACE FUNCTION enforce_seat_cap() RETURNS trigger AS $$
DECLARE
  taken integer;
  cap integer;
BEGIN
  IF NEW.status NOT IN ('HELD', 'CONFIRMED', 'COMPLETED') THEN
    RETURN NEW;
  END IF;
  IF NEW.status = 'HELD' AND (NEW."holdExpiresAt" IS NULL OR NEW."holdExpiresAt" <= now()) THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM "Occurrence" WHERE id = NEW."occurrenceId" FOR UPDATE;
  SELECT LEAST(g.capacity, 4) INTO cap
    FROM "Occurrence" o JOIN "Group" g ON g.id = o."groupId"
    WHERE o.id = NEW."occurrenceId";
  SELECT count(*) INTO taken FROM "Booking" b
    WHERE b."occurrenceId" = NEW."occurrenceId"
      AND b.id <> NEW.id
      AND (b.status IN ('CONFIRMED', 'COMPLETED')
           OR (b.status = 'HELD' AND b."holdExpiresAt" > now()));
  IF taken >= COALESCE(cap, 4) THEN
    RAISE EXCEPTION 'SEAT_CAP_EXCEEDED: occurrence % already has % active seats', NEW."occurrenceId", taken
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS booking_seat_cap ON "Booking";
CREATE TRIGGER booking_seat_cap
  BEFORE INSERT OR UPDATE OF status, "holdExpiresAt", "occurrenceId" ON "Booking"
  FOR EACH ROW EXECUTE FUNCTION enforce_seat_cap();

-- Group capacity can never exceed the service cap.
ALTER TABLE "Group" ADD CONSTRAINT group_capacity_max_4 CHECK (capacity BETWEEN 1 AND 4);

-- Audit events are append-only.
CREATE OR REPLACE FUNCTION audit_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Audit events are immutable';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS audit_no_update ON "AuditEvent";
CREATE TRIGGER audit_no_update BEFORE UPDATE OR DELETE ON "AuditEvent"
  FOR EACH ROW EXECUTE FUNCTION audit_immutable();

-- Payment provider events are immutable too.
DROP TRIGGER IF EXISTS payment_event_no_delete ON "PaymentEvent";
CREATE TRIGGER payment_event_no_delete BEFORE DELETE ON "PaymentEvent"
  FOR EACH ROW EXECUTE FUNCTION audit_immutable();
