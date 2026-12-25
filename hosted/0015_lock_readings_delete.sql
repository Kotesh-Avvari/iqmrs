CREATE TRIGGER lock_readings_delete BEFORE DELETE ON readings BEGIN SELECT RAISE(ABORT,'Protected quality record'); END;
