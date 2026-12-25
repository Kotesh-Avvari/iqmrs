CREATE TRIGGER lock_plan_versions_update BEFORE UPDATE ON plan_versions BEGIN SELECT RAISE(ABORT,'Protected quality record'); END;
