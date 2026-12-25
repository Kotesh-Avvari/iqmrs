CREATE TRIGGER signal_case AFTER INSERT ON readings WHEN NEW.incident IS NOT NULL BEGIN INSERT INTO cases(slot,state) VALUES(NEW.slot,NEW.incident); END;
