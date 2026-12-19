-- Additional public feeds are only used by the local scanner.
INSERT OR IGNORE INTO platforms (id, name, display_name, base_url, requires_browser) VALUES
('sylk', 'sylk', 'SYLK', 'https://sylk-store.com', 0),
('ndwc0', 'ndwc0', 'NDWC0', 'https://ndwc0shop.com', 0),
('nishikino', 'nishikino', 'NISHIKINO', 'https://shop-nishikino7.com', 0),
('hamlets', 'hamlets', 'Hamlet''s Vintage', 'https://hamletsvintage.com', 0);

CREATE VIRTUAL TABLE listing_fts USING fts5(title, brand, description, labels, tokenize='unicode61 remove_diacritics 2');
INSERT INTO listing_fts(rowid,title,brand,description,labels) SELECT rowid, title, brand, description, label_facts FROM products;
CREATE TRIGGER listing_insert AFTER INSERT ON products BEGIN
  INSERT INTO listing_fts(rowid,title,brand,description,labels) VALUES (new.rowid,new.title,new.brand,new.description,new.label_facts);
END;
CREATE TRIGGER listing_update AFTER UPDATE OF title, brand, description, label_facts ON products
WHEN old.title IS NOT new.title OR old.brand IS NOT new.brand OR old.description IS NOT new.description OR old.label_facts IS NOT new.label_facts BEGIN
  UPDATE listing_fts SET title=new.title,brand=new.brand,description=new.description,labels=new.label_facts WHERE rowid=new.rowid;
END;
CREATE TRIGGER listing_delete AFTER DELETE ON products BEGIN
  DELETE FROM listing_fts WHERE rowid=old.rowid;
END;
CREATE TABLE cache(key TEXT PRIMARY KEY, value TEXT, expires INTEGER);
CREATE TABLE pages(url TEXT PRIMARY KEY, etag TEXT, modified TEXT, body TEXT);
CREATE TABLE fingerprints(id TEXT PRIMARY KEY, digest TEXT NOT NULL);
CREATE TABLE images(url TEXT PRIMARY KEY, digest TEXT, hash TEXT, analysis TEXT);
CREATE TABLE source_runs(source TEXT, checked_at TEXT, requests INTEGER, added INTEGER, sets INTEGER, error TEXT);
CREATE TABLE visits(platform TEXT PRIMARY KEY, next_at INTEGER);
