-- Additive migration: existing customer accounts, invoices and payments are untouched.
CREATE TABLE marketing_agents (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL COLLATE NOCASE UNIQUE,
 salt TEXT NOT NULL, password_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 coupon TEXT NOT NULL COLLATE NOCASE UNIQUE, commission_bps INTEGER NOT NULL CHECK(commission_bps BETWEEN 0 AND 10000),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX marketing_agents_page ON marketing_agents(created_at DESC,id DESC);
CREATE TABLE marketing_sessions (
 token_hash TEXT PRIMARY KEY, agent_id TEXT NOT NULL REFERENCES marketing_agents(id), expires_at INTEGER NOT NULL
);
CREATE INDEX marketing_sessions_agent ON marketing_sessions(agent_id);
CREATE TABLE marketing_plans (
 id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE, price_paise INTEGER NOT NULL CHECK(price_paise>0),
 duration_days INTEGER NOT NULL CHECK(duration_days BETWEEN 1 AND 3650), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX marketing_plans_page ON marketing_plans(created_at DESC,id DESC);
CREATE INDEX marketing_plans_active_name ON marketing_plans(active,name);
CREATE TABLE marketing_leads (
 id TEXT PRIMARY KEY, agent_id TEXT NOT NULL REFERENCES marketing_agents(id), source_sr TEXT NOT NULL DEFAULT '',
 name TEXT NOT NULL, company TEXT NOT NULL, mobile TEXT NOT NULL UNIQUE, address TEXT NOT NULL DEFAULT '',
 stage TEXT NOT NULL DEFAULT 'new' CHECK(stage IN ('new','contacted','interested','demo','follow_up','lost','pending','paid')),
 next_followup TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX marketing_leads_agent_page ON marketing_leads(agent_id,created_at DESC,id DESC);
CREATE INDEX marketing_leads_agent_stage_page ON marketing_leads(agent_id,stage,created_at DESC,id DESC);
CREATE INDEX marketing_leads_page ON marketing_leads(created_at DESC,id DESC);
CREATE INDEX marketing_leads_stage_page ON marketing_leads(stage,created_at DESC,id DESC);
CREATE INDEX marketing_leads_agent_name ON marketing_leads(agent_id,name COLLATE NOCASE);
CREATE INDEX marketing_leads_agent_company ON marketing_leads(agent_id,company COLLATE NOCASE);
CREATE INDEX marketing_leads_name ON marketing_leads(name COLLATE NOCASE);
CREATE INDEX marketing_leads_company ON marketing_leads(company COLLATE NOCASE);
CREATE INDEX marketing_leads_agent_followup ON marketing_leads(agent_id,next_followup);
CREATE TABLE marketing_notes (
 id TEXT PRIMARY KEY, lead_id TEXT NOT NULL REFERENCES marketing_leads(id), agent_id TEXT NOT NULL REFERENCES marketing_agents(id),
 note TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX marketing_notes_page ON marketing_notes(lead_id,created_at DESC,id DESC);
CREATE TABLE marketing_sales (
 id TEXT PRIMARY KEY, lead_id TEXT NOT NULL REFERENCES marketing_leads(id), agent_id TEXT NOT NULL REFERENCES marketing_agents(id),
 plan_id TEXT NOT NULL REFERENCES marketing_plans(id), plan_name TEXT NOT NULL, duration_days INTEGER NOT NULL,
 coupon TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK(amount_paise>0), commission_bps INTEGER NOT NULL,
 commission_paise INTEGER NOT NULL CHECK(commission_paise>=0), method TEXT NOT NULL CHECK(method IN ('Bank','UPI','Cash')),
 reference TEXT NOT NULL, franchise_name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 tenant_id TEXT UNIQUE REFERENCES tenants(id), payment_id TEXT UNIQUE REFERENCES manual_payments(id),
 reviewed_by TEXT REFERENCES users(id), reviewed_at TEXT, review_note TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX marketing_one_open_sale ON marketing_sales(lead_id) WHERE status IN ('pending','approved');
CREATE UNIQUE INDEX marketing_cash_reference ON marketing_sales(reference) WHERE status IN ('pending','approved') AND method='Cash';
CREATE UNIQUE INDEX marketing_pending_utr ON marketing_sales(reference) WHERE status='pending' AND method IN ('Bank','UPI');
CREATE INDEX marketing_sales_agent_page ON marketing_sales(agent_id,created_at DESC,id DESC);
CREATE INDEX marketing_sales_agent_status_page ON marketing_sales(agent_id,status,created_at DESC,id DESC);
CREATE INDEX marketing_sales_status_page ON marketing_sales(status,created_at DESC,id DESC);
CREATE INDEX marketing_sales_page ON marketing_sales(created_at DESC,id DESC);
CREATE TABLE marketing_metrics (
 agent_id TEXT PRIMARY KEY REFERENCES marketing_agents(id), leads INTEGER NOT NULL DEFAULT 0,
 pending INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0,
 revenue_paise INTEGER NOT NULL DEFAULT 0, commission_paise INTEGER NOT NULL DEFAULT 0
);
CREATE TRIGGER marketing_agent_metrics AFTER INSERT ON marketing_agents BEGIN
 INSERT INTO marketing_metrics(agent_id) VALUES(NEW.id);
END;
CREATE TRIGGER marketing_lead_metrics AFTER INSERT ON marketing_leads BEGIN
 UPDATE marketing_metrics SET leads=leads+1 WHERE agent_id=NEW.agent_id;
END;
CREATE TRIGGER marketing_lead_guard BEFORE UPDATE OF stage ON marketing_leads WHEN OLD.stage IN ('pending','paid') AND NEW.stage<>OLD.stage BEGIN
 SELECT CASE WHEN OLD.stage='paid' OR EXISTS(SELECT 1 FROM marketing_sales WHERE lead_id=OLD.id AND status='pending') THEN RAISE(ABORT,'lead_locked') END;
END;
CREATE TRIGGER marketing_sale_guard BEFORE INSERT ON marketing_sales BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM marketing_leads l JOIN marketing_agents a ON a.id=l.agent_id JOIN marketing_plans p ON p.id=NEW.plan_id WHERE l.id=NEW.lead_id AND l.agent_id=NEW.agent_id AND l.stage NOT IN ('pending','paid','lost') AND a.active=1 AND p.active=1 AND a.coupon=NEW.coupon AND a.commission_bps=NEW.commission_bps AND p.price_paise=NEW.amount_paise AND p.name=NEW.plan_name AND p.duration_days=NEW.duration_days) THEN RAISE(ABORT,'sale_changed') END;
 SELECT CASE WHEN NEW.method IN ('Bank','UPI') AND EXISTS(SELECT 1 FROM payment_utr_registry WHERE normalized_utr=NEW.reference) THEN RAISE(ABORT,'utr_used') END;
END;
CREATE TRIGGER marketing_sale_pending AFTER INSERT ON marketing_sales BEGIN
 UPDATE marketing_leads SET stage='pending',updated_at=CURRENT_TIMESTAMP WHERE id=NEW.lead_id;
 UPDATE marketing_metrics SET pending=pending+1 WHERE agent_id=NEW.agent_id;
END;
CREATE TRIGGER marketing_sale_review_guard BEFORE UPDATE OF status ON marketing_sales BEGIN
 SELECT CASE WHEN OLD.status<>'pending' OR NEW.status NOT IN ('approved','rejected') THEN RAISE(ABORT,'sale_already_reviewed') END;
 SELECT CASE WHEN NEW.status='approved' AND (NEW.tenant_id IS NULL OR NEW.payment_id IS NULL OR NEW.reviewed_by IS NULL) THEN RAISE(ABORT,'missing_activation') END;
END;
CREATE TRIGGER marketing_sale_review AFTER UPDATE OF status ON marketing_sales BEGIN
 UPDATE marketing_leads SET stage=CASE WHEN NEW.status='approved' THEN 'paid' ELSE 'follow_up' END,updated_at=CURRENT_TIMESTAMP WHERE id=NEW.lead_id;
 UPDATE marketing_metrics SET pending=pending-1,paid=paid+CASE WHEN NEW.status='approved' THEN 1 ELSE 0 END,
 revenue_paise=revenue_paise+CASE WHEN NEW.status='approved' THEN NEW.amount_paise ELSE 0 END,
 commission_paise=commission_paise+CASE WHEN NEW.status='approved' THEN NEW.commission_paise ELSE 0 END WHERE agent_id=NEW.agent_id;
END;
CREATE TRIGGER marketing_lead_reassign AFTER UPDATE OF agent_id ON marketing_leads WHEN OLD.agent_id<>NEW.agent_id BEGIN
 UPDATE marketing_metrics SET leads=leads-1 WHERE agent_id=OLD.agent_id;
 UPDATE marketing_metrics SET leads=leads+1 WHERE agent_id=NEW.agent_id;
END;
CREATE TRIGGER marketing_plan_active_limit_insert BEFORE INSERT ON marketing_plans WHEN NEW.active=1 BEGIN
 SELECT CASE WHEN (SELECT COUNT(*) FROM marketing_plans WHERE active=1)>=50 THEN RAISE(ABORT,'active_plan_limit') END;
END;
CREATE TRIGGER marketing_plan_active_limit_update BEFORE UPDATE OF active ON marketing_plans WHEN OLD.active=0 AND NEW.active=1 BEGIN
 SELECT CASE WHEN (SELECT COUNT(*) FROM marketing_plans WHERE active=1)>=50 THEN RAISE(ABORT,'active_plan_limit') END;
END;
