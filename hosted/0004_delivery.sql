CREATE TABLE delivery (
 request_id TEXT PRIMARY KEY, created INTEGER NOT NULL, actor TEXT NOT NULL, recipient TEXT NOT NULL,
 kind TEXT NOT NULL, incident INTEGER, status TEXT NOT NULL, receipt TEXT
);
