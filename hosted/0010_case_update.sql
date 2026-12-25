CREATE TRIGGER case_change_record AFTER UPDATE ON cases BEGIN INSERT INTO case_journal(at,incident,revision,state) VALUES(unixepoch(),NEW.id,NEW.revision,NEW.state); END;
