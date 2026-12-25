CREATE TRIGGER lock_plan_versions_delete BEFORE DELETE ON plan_versions BEGIN SELECT RAISE(ABORT,'Protected quality record'); END;
