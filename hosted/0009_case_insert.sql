CREATE TRIGGER new_case_record AFTER INSERT ON cases BEGIN INSERT INTO case_journal(at,incident,revision,state) VALUES(unixepoch(),NEW.id,NEW.revision,NEW.state); END;
