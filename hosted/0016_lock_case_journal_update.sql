CREATE TRIGGER lock_case_journal_update BEFORE UPDATE ON case_journal BEGIN SELECT RAISE(ABORT,'Protected quality record'); END;
