CREATE TRIGGER lock_case_journal_delete BEFORE DELETE ON case_journal BEGIN SELECT RAISE(ABORT,'Protected quality record'); END;
