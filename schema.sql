-- Luxury Coat Finder Database Schema
-- Run with: wrangler d1 execute luxury-coat-finder --local --file=schema.sql

-- Platforms table - all resale platforms we scrape
CREATE TABLE IF NOT EXISTS platforms (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    display_name TEXT NOT NULL,
    base_url TEXT NOT NULL,
    search_url_template TEXT,
    logo_url TEXT,
    is_active INTEGER DEFAULT 1,
    scrape_priority INTEGER DEFAULT 1,
    rate_limit_rpm INTEGER DEFAULT 30,
    requires_browser INTEGER DEFAULT 0,
    selector_config TEXT, -- JSON with CSS selectors for parsing
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Products table - all coat listings found
CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY, -- platform-specific ID + platform prefix
    platform_id TEXT NOT NULL,
    external_id TEXT NOT NULL,
    url TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    brand TEXT,
    model TEXT,
    description TEXT,
    
    -- Material composition
    material_cashmere_pct INTEGER DEFAULT 0,
    material_alpaca_pct INTEGER DEFAULT 0,
    material_camel_hair_pct INTEGER DEFAULT 0,
    material_vicuna_pct INTEGER DEFAULT 0,
    material_wool_pct INTEGER DEFAULT 0,
    material_silk_pct INTEGER DEFAULT 0,
    material_other TEXT, -- JSON array of other materials
    
    -- Color (exclude black)
    color_primary TEXT,
    color_secondary TEXT,
    color_hex TEXT,
    is_black INTEGER DEFAULT 0,
    
    -- Size (EU 52 target)
    size_eu TEXT,
    size_us TEXT,
    size_uk TEXT,
    size_it TEXT,
    size_fr TEXT,
    size_jp TEXT,
    size_measured_chest_cm REAL,
    size_measured_waist_cm REAL,
    size_measured_length_cm REAL,
    size_measured_sleeve_cm REAL,
    size_fit TEXT, -- slim, regular, relaxed, oversized
    
    -- Dimensions (target: length >= 120cm)
    length_cm REAL,
    chest_cm REAL,
    shoulder_cm REAL,
    sleeve_cm REAL,
    
    -- Pricing
    price_original_cents INTEGER,
    price_current_cents INTEGER,
    price_currency TEXT DEFAULT 'EUR',
    discount_pct INTEGER DEFAULT 0,
    
    -- Condition
    condition TEXT, -- new, like_new, excellent, good, fair, poor
    condition_notes TEXT,
    
    -- Images
    image_urls TEXT, -- JSON array
    thumbnail_url TEXT,
    
    -- Location & Shipping
    seller_location TEXT,
    ships_to TEXT, -- JSON array of countries
    shipping_cost_cents INTEGER,
    ships_from TEXT,
    
    -- Metadata
    listed_at DATETIME,
    scraped_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_seen_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    is_active INTEGER DEFAULT 1,
    is_sold INTEGER DEFAULT 0,
    
    -- Search optimization
    search_vector TEXT, -- For full-text search
    material_score REAL, -- 0-1 score for material match
    size_score REAL, -- 0-1 score for size match
    length_score REAL, -- 0-1 score for length match
    color_score REAL, -- 0-1 score for color match (0 if black)
    total_score REAL, -- Combined relevance score
    
    FOREIGN KEY (platform_id) REFERENCES platforms(id)
);

-- Indexes for fast searching
CREATE INDEX IF NOT EXISTS idx_products_platform ON products(platform_id);
CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand);
CREATE INDEX IF NOT EXISTS idx_products_material_cashmere ON products(material_cashmere_pct);
CREATE INDEX IF NOT EXISTS idx_products_material_alpaca ON products(material_alpaca_pct);
CREATE INDEX IF NOT EXISTS idx_products_material_vicuna ON products(material_vicuna_pct);
CREATE INDEX IF NOT EXISTS idx_products_material_camel ON products(material_camel_hair_pct);
CREATE INDEX IF NOT EXISTS idx_products_size_eu ON products(size_eu);
CREATE INDEX IF NOT EXISTS idx_products_length ON products(length_cm);
CREATE INDEX IF NOT EXISTS idx_products_price ON products(price_current_cents);
CREATE INDEX IF NOT EXISTS idx_products_color_black ON products(is_black);
CREATE INDEX IF NOT EXISTS idx_products_condition ON products(condition);
CREATE INDEX IF NOT EXISTS idx_products_active ON products(is_active, is_sold);
CREATE INDEX IF NOT EXISTS idx_products_scores ON products(total_score DESC);
CREATE INDEX IF NOT EXISTS idx_products_listed ON products(listed_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_scraped ON products(scraped_at DESC);

-- Scraping jobs log
CREATE TABLE IF NOT EXISTS scrape_jobs (
    id TEXT PRIMARY KEY,
    platform_id TEXT NOT NULL,
    job_type TEXT NOT NULL, -- 'search', 'detail', 'refresh'
    status TEXT NOT NULL, -- 'pending', 'running', 'completed', 'failed'
    search_query TEXT,
    search_params TEXT, -- JSON
    products_found INTEGER DEFAULT 0,
    products_new INTEGER DEFAULT 0,
    products_updated INTEGER DEFAULT 0,
    error_message TEXT,
    started_at DATETIME,
    completed_at DATETIME,
    duration_ms INTEGER,
    FOREIGN KEY (platform_id) REFERENCES platforms(id)
);

CREATE INDEX IF NOT EXISTS idx_scrape_jobs_platform ON scrape_jobs(platform_id);
CREATE INDEX IF NOT EXISTS idx_scrape_jobs_status ON scrape_jobs(status);
CREATE INDEX IF NOT EXISTS idx_scrape_jobs_started ON scrape_jobs(started_at DESC);

-- User preferences / saved searches
CREATE TABLE IF NOT EXISTS user_preferences (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    target_materials TEXT, -- JSON array: ['cashmere', 'alpaca', 'camel_hair', 'vicuna']
    excluded_colors TEXT, -- JSON array: ['black']
    target_size_eu TEXT, -- '52'
    target_size_us TEXT,
    target_size_uk TEXT,
    min_length_cm REAL DEFAULT 120,
    max_price_cents INTEGER,
    preferred_brands TEXT, -- JSON array
    preferred_conditions TEXT, -- JSON array
    ships_to_country TEXT,
    notifications_enabled INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Saved products / watchlist
CREATE TABLE IF NOT EXISTS saved_products (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    saved_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    notes TEXT,
    FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE INDEX IF NOT EXISTS idx_saved_products_user ON saved_products(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_products_product ON saved_products(product_id);

-- Price history tracking
CREATE TABLE IF NOT EXISTS price_history (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    price_cents INTEGER NOT NULL,
    currency TEXT DEFAULT 'EUR',
    recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE INDEX IF NOT EXISTS idx_price_history_product ON price_history(product_id);
CREATE INDEX IF NOT EXISTS idx_price_history_recorded ON price_history(recorded_at DESC);

-- Platform-specific search configurations
CREATE TABLE IF NOT EXISTS platform_searches (
    id TEXT PRIMARY KEY,
    platform_id TEXT NOT NULL,
    search_name TEXT NOT NULL,
    search_url TEXT NOT NULL,
    search_params TEXT, -- JSON
    selectors TEXT, -- JSON with CSS selectors
    pagination_selector TEXT,
    next_page_selector TEXT,
    max_pages INTEGER DEFAULT 10,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (platform_id) REFERENCES platforms(id)
);

-- Material keywords for detection (multilingual)
CREATE TABLE IF NOT EXISTS material_keywords (
    id TEXT PRIMARY KEY,
    material_type TEXT NOT NULL, -- 'cashmere', 'alpaca', 'camel_hair', 'vicuna', 'wool', 'silk'
    language TEXT NOT NULL, -- 'en', 'fr', 'de', 'it', 'es', 'pt', 'ja', 'zh', 'ko'
    keywords TEXT NOT NULL, -- JSON array of keywords
    weight REAL DEFAULT 1.0
);

-- Insert default platforms
INSERT OR IGNORE INTO platforms (id, name, display_name, base_url, search_url_template, logo_url, is_active, scrape_priority, rate_limit_rpm, requires_browser, selector_config) VALUES
-- Major luxury resale platforms
('vestiaire', 'vestiaire', 'Vestiaire Collective', 'https://www.vestiairecollective.com', 'https://www.vestiairecollective.com/search/?search=1&q={query}', 'https://cdn-images.vestiairecollective.com/logo.svg', 1, 1, 20, 1, '{"productCard": ".product-card", "title": ".product-card__title", "price": ".product-card__price", "brand": ".product-card__brand", "image": ".product-card__image img", "link": ".product-card__link", "condition": ".product-card__condition", "location": ".product-card__location"}'),
('therealreal', 'therealreal', 'The RealReal', 'https://www.therealreal.com', 'https://www.therealreal.com/search?keywords={query}', 'https://www.therealreal.com/assets/logo.svg', 1, 1, 15, 1, '{"productCard": ".product-card", "title": ".product-card__name", "price": ".product-card__price", "brand": ".product-card__designer", "image": ".product-card__image img", "link": ".product-card__link", "condition": ".product-card__condition"}'),
('grailed', 'grailed', 'Grailed', 'https://www.grailed.com', 'https://www.grailed.com/search?q={query}', 'https://grailed.com/assets/logo.svg', 1, 1, 20, 1, '{"productCard": ".feed-item", "title": ".feed-item__title", "price": ".feed-item__price", "brand": ".feed-item__designer", "image": ".feed-item__image img", "link": ".feed-item__link", "condition": ".feed-item__condition", "size": ".feed-item__size"}'),
('rebag', 'rebag', 'Rebag', 'https://www.rebag.com', 'https://www.rebag.com/search?q={query}', 'https://www.rebag.com/logo.svg', 1, 2, 20, 1, '{}'),
('fashionphile', 'fashionphile', 'Fashionphile', 'https://www.fashionphile.com', 'https://www.fashionphile.com/search?q={query}', 'https://www.fashionphile.com/logo.svg', 1, 2, 15, 1, '{}'),
('tradesy', 'tradesy', 'Tradesy', 'https://www.tradesy.com', 'https://www.tradesy.com/search?q={query}', 'https://www.tradesy.com/logo.svg', 1, 2, 20, 1, '{}'),
('videdressing', 'videdressing', 'Videdressing', 'https://www.videdressing.com', 'https://www.videdressing.com/recherche?q={query}', 'https://www.videdressing.com/logo.svg', 1, 2, 15, 1, '{}'),
('luxurygaragesale', 'luxurygaragesale', 'Luxury Garage Sale', 'https://www.luxurygaragesale.com', 'https://www.luxurygaragesale.com/search?q={query}', 'https://www.luxurygaragesale.com/logo.svg', 1, 2, 15, 1, '{}'),
('stockx', 'stockx', 'StockX', 'https://stockx.com', 'https://stockx.com/search?s={query}', 'https://stockx.com/logo.svg', 1, 2, 10, 1, '{}'),
('goat', 'goat', 'GOAT', 'https://www.goat.com', 'https://www.goat.com/search?q={query}', 'https://www.goat.com/logo.svg', 1, 2, 10, 1, '{}'),
('ebay', 'ebay', 'eBay Luxury', 'https://www.ebay.com', 'https://www.ebay.com/sch/i.html?_nkw={query}&LH_ItemCondition=3000', 'https://www.ebay.com/logo.svg', 1, 3, 30, 0, '{}'),
('poshmark', 'poshmark', 'Poshmark', 'https://poshmark.com', 'https://poshmark.com/search?query={query}', 'https://poshmark.com/logo.svg', 1, 3, 20, 1, '{}'),
('depop', 'depop', 'Depop', 'https://depop.com', 'https://depop.com/search?q={query}', 'https://depop.com/logo.svg', 1, 3, 20, 1, '{}'),
('vinted', 'vinted', 'Vinted', 'https://www.vinted.com', 'https://www.vinted.com/catalog?search_text={query}', 'https://www.vinted.com/logo.svg', 1, 3, 15, 1, '{}'),
('thredup', 'thredup', 'ThredUp Luxury', 'https://www.thredup.com', 'https://www.thredup.com/search?search_tags={query}', 'https://www.thredup.com/logo.svg', 1, 3, 15, 1, '{}'),
('farfetch_preowned', 'farfetch_preowned', 'Farfetch Pre-Owned', 'https://www.farfetch.com', 'https://www.farfetch.com/shopping/men/pre-owned/items.aspx?view=180&q={query}', 'https://www.farfetch.com/logo.svg', 1, 1, 15, 1, '{}'),
('netaporter_preowned', 'netaporter_preowned', 'Net-a-Porter Pre-Owned', 'https://www.net-a-porter.com', 'https://www.net-a-porter.com/en-us/shop/pre-owned?search={query}', 'https://www.net-a-porter.com/logo.svg', 1, 1, 15, 1, '{}'),
('ssense_preowned', 'ssense_preowned', 'SSENSE Pre-Owned', 'https://www.ssense.com', 'https://www.ssense.com/en-us/men/pre-owned?q={query}', 'https://www.ssense.com/logo.svg', 1, 1, 15, 1, '{}'),
('mytheresa_preowned', 'mytheresa_preowned', 'MyTheresa Pre-Owned', 'https://www.mytheresa.com', 'https://www.mytheresa.com/pre-owned?q={query}', 'https://www.mytheresa.com/logo.svg', 1, 1, 15, 1, '{}'),
('matches_preowned', 'matches_preowned', 'MatchesFashion Pre-Owned', 'https://www.matchesfashion.com', 'https://www.matchesfashion.com/pre-owned?q={query}', 'https://www.matchesfashion.com/logo.svg', 1, 1, 15, 1, '{}'),
('yoox', 'yoox', 'YOOX', 'https://www.yoox.com', 'https://www.yoox.com/search?keyword={query}', 'https://www.yoox.com/logo.svg', 1, 2, 20, 0, '{}'),
('theoutnet', 'theoutnet', 'The Outnet', 'https://www.theoutnet.com', 'https://www.theoutnet.com/en-us/shop/search?q={query}', 'https://www.theoutnet.com/logo.svg', 1, 2, 20, 0, '{}');

-- Insert default material keywords (multilingual)
INSERT OR IGNORE INTO material_keywords (id, material_type, language, keywords, weight) VALUES
-- Cashmere
('cashmere_en', 'cashmere', 'en', '["cashmere", "cashmere wool", "kashmir"]', 1.0),
('cashmere_fr', 'cashmere', 'fr', '["cachemire", "laine cachemire"]', 1.0),
('cashmere_de', 'cashmere', 'de', '["kaschmir", "kaschmirwolle"]', 1.0),
('cashmere_it', 'cashmere', 'it', '["cachemire", "lana cachemire"]', 1.0),
('cashmere_es', 'cashmere', 'es', '["cachemira", "lana cachemira"]', 1.0),
('cashmere_ja', 'cashmere', 'ja', '["カシミヤ", "カシミア", "カシミール"]', 1.0),
('cashmere_zh', 'cashmere', 'zh', '["羊绒", "开司米", "克什米尔"]', 1.0),
('cashmere_ko', 'cashmere', 'ko', '["캐시미어", "카시미어"]', 1.0),
-- Alpaca
('alpaca_en', 'alpaca', 'en', '["alpaca", "baby alpaca", "royal alpaca", "suri alpaca", "huacaya alpaca"]', 1.0),
('alpaca_fr', 'alpaca', 'fr', '["alpaga", "bébé alpaga", "royal alpaga"]', 1.0),
('alpaca_de', 'alpaca', 'de', '["alpaka", "baby alpaka"]', 1.0),
('alpaca_it', 'alpaca', 'it', '["alpaca", "baby alpaca", "alpaca reale"]', 1.0),
('alpaca_es', 'alpaca', 'es', '["alpaca", "bebé alpaca", "alpaca real"]', 1.0),
('alpaca_ja', 'alpaca', 'ja', '["アルパカ", "ベビーアルパカ", "ロイヤルアルパカ"]', 1.0),
('alpaca_zh', 'alpaca', 'zh', '["羊驼毛", "阿尔帕卡", "婴儿羊驼毛"]', 1.0),
('alpaca_ko', 'alpaca', 'ko', '["알파카", "베이비 알파카", "로얄 알파카"]', 1.0),
-- Camel Hair
('camel_en', 'camel_hair', 'en', '["camel hair", "camelhair", "camel wool", "bactrian camel", "dromedary camel"]', 1.0),
('camel_fr', 'camel_hair', 'fr', '["poil de chameau", "laine de chameau", "chameau"]', 1.0),
('camel_de', 'camel_hair', 'de', '["kamelhaar", "kamelwolle"]', 1.0),
('camel_it', 'camel_hair', 'it', '["pelo di cammello", "lana di cammello"]', 1.0),
('camel_es', 'camel_hair', 'es', '["pelo de camello", "lana de camello"]', 1.0),
('camel_ja', 'camel_hair', 'ja', '["ラクダ毛", "キャメルヘア", "キャメル"]', 1.0),
('camel_zh', 'camel_hair', 'zh', '["骆驼毛", "驼绒"]', 1.0),
('camel_ko', 'camel_hair', 'ko', '["낙타털", "캐멀 헤어"]', 1.0),
-- Vicuna
('vicuna_en', 'vicuna', 'en', '["vicuna", "vicuña", "vicuna wool"]', 1.5), -- Higher weight for rarity
('vicuna_fr', 'vicuna', 'fr', '["vigogne", "laine de vigogne"]', 1.5),
('vicuna_de', 'vicuna', 'de', '["vikunja", "vikunjawolle"]', 1.5),
('vicuna_it', 'vicuna', 'it', '["vigogna", "lana di vigogna"]', 1.5),
('vicuna_es', 'vicuna', 'es', '["vicuña", "lana de vicuña"]', 1.5),
('vicuna_ja', 'vicuna', 'ja', '["ビクーニャ", "ビクーニャウール"]', 1.5),
('vicuna_zh', 'vicuna', 'zh', '["维库纳", "小羊驼毛"]', 1.5),
('vicuna_ko', 'vicuna', 'ko', '["비쿠냐", "비쿠냐 울"]', 1.5);