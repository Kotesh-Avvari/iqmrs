CREATE UNIQUE INDEX one_open_per_parameter ON cases(slot) WHERE closed=0;
