-- What a stock movement means. Older rows keep 'other'; corrections keep the kind of the movement they undo.
ALTER TABLE stock_moves ADD COLUMN kind TEXT NOT NULL DEFAULT 'other' CHECK(kind IN ('other','reception','transfer','consumption','sale','customer_return','supplier_return','shortage','surplus'));
ALTER TABLE stock_moves ADD COLUMN sale_id TEXT REFERENCES stock_moves(id);
ALTER TABLE stock_moves ADD COLUMN count_id TEXT REFERENCES stock_counts(id);
ALTER TABLE stock_moves ADD COLUMN entered TEXT NOT NULL DEFAULT '' CHECK(length(entered)<=80);
CREATE UNIQUE INDEX stock_move_count ON stock_moves(count_id,product_id) WHERE count_id IS NOT NULL AND reversal_of IS NULL;
CREATE INDEX stock_move_sale ON stock_moves(sale_id) WHERE sale_id IS NOT NULL;
CREATE TRIGGER stock_move_kind_guard BEFORE INSERT ON stock_moves WHEN
 (NEW.reversal_of IS NULL AND (
  (NEW.kind IN ('reception','customer_return','surplus') AND (NEW.from_location IS NOT NULL OR NEW.to_location IS NULL))
  OR (NEW.kind IN ('consumption','sale','supplier_return','shortage') AND (NEW.to_location IS NOT NULL OR NEW.from_location IS NULL))
  OR (NEW.kind='transfer' AND (NEW.from_location IS NULL OR NEW.to_location IS NULL))
  OR (NEW.sale_id IS NOT NULL)<>(NEW.kind='customer_return')
  OR (NEW.count_id IS NOT NULL)<>(NEW.kind IN ('shortage','surplus'))
  -- A return belongs to one valid sale and never exceeds what was sold.
  OR (NEW.kind='customer_return' AND NEW.quantity>coalesce((SELECT s.quantity FROM stock_moves s WHERE s.id=NEW.sale_id AND s.kind='sale' AND s.reversal_of IS NULL AND s.workspace_id=NEW.workspace_id AND s.client_id=NEW.client_id AND s.product_id=NEW.product_id AND NOT EXISTS(SELECT 1 FROM stock_moves r WHERE r.reversal_of=s.id)),0)
   -coalesce((SELECT sum(x.quantity) FROM stock_moves x WHERE x.sale_id=NEW.sale_id AND x.reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM stock_moves r WHERE r.reversal_of=x.id)),0))
  -- An adjustment is exactly the approved difference, with no other movement since the count began.
  OR (NEW.count_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_counts c,json_each(c.snapshot) l WHERE c.id=NEW.count_id AND c.state='reviewed' AND c.workspace_id=NEW.workspace_id AND c.client_id=NEW.client_id
    AND c.location_id=coalesce(NEW.from_location,NEW.to_location) AND json_extract(l.value,'$.product_id')=NEW.product_id
    AND json_extract(c.actual,'$."'||NEW.product_id||'"')-json_extract(l.value,'$.expected_milli')=CASE NEW.kind WHEN 'surplus' THEN NEW.quantity ELSE -NEW.quantity END
    AND NOT EXISTS(SELECT 1 FROM stock_moves m WHERE m.workspace_id=c.workspace_id AND m.client_id=c.client_id AND m.count_id IS NOT c.id AND m.ordinal>coalesce((SELECT o.ordinal FROM stock_moves o WHERE o.id=c.stock_revision),0))))
 ))
 OR (NEW.reversal_of IS NOT NULL AND (NEW.sale_id IS NOT NULL OR NEW.count_id IS NOT NULL OR NEW.kind IS NOT (SELECT kind FROM stock_moves WHERE id=NEW.reversal_of)
  OR EXISTS(SELECT 1 FROM stock_moves x WHERE x.sale_id=NEW.reversal_of AND x.reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM stock_moves r WHERE r.reversal_of=x.id))))
BEGIN SELECT RAISE(ABORT,'stock_move_guard'); END;
