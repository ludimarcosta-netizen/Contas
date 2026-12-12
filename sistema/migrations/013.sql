CREATE TABLE expense_attachments (
  id INTEGER PRIMARY KEY,
  expense_id INTEGER NOT NULL REFERENCES expenses(id),
  name TEXT NOT NULL,
  content BLOB NOT NULL CHECK(length(content) BETWEEN 1 AND 5242880),
  uploaded_by INTEGER NOT NULL REFERENCES users(id)
);
CREATE INDEX expense_attachments_expense ON expense_attachments(expense_id);
PRAGMA user_version = 13;
