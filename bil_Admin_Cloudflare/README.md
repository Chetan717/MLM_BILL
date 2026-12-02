# Admin App (separate deployment)

Super Admin React dashboard, plus shared Cloudflare API with D1/R2. Deploy **first** using the commands in `../README.md`. Only Super Admin roles can open the UI. Existing Worker route permissions enforce tenant separation and license checks.

`wrangler.jsonc` name: `mlm-saas-admin`. Franchise Worker binds to this exact name.
