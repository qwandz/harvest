-- What the accountant decided for one supplier at one firm. Applied only to electronic invoices, and only when every check passes.
CREATE TABLE supplier_rules(
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 supplier_cui TEXT NOT NULL CHECK(length(supplier_cui) BETWEEN 2 AND 20),
 account TEXT NOT NULL CHECK(length(account) BETWEEN 2 AND 25),
 deduction TEXT NOT NULL DEFAULT '' CHECK(deduction IN ('','N50','I')),
 reverse TEXT NOT NULL CHECK(reverse IN ('yes','no')),
 cash_vat TEXT NOT NULL CHECK(cash_vat IN ('yes','no')),
 actor TEXT NOT NULL REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(client_id,supplier_cui)
);
