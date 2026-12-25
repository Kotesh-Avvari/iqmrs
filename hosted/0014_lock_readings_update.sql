CREATE TRIGGER lock_readings_update BEFORE UPDATE ON readings BEGIN SELECT RAISE(ABORT,'Protected quality record'); END;
