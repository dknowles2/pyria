# Pyria Game Server

Lightweight zero-dependency **Python 3 stdlib + SQLite** HTTP server that serves the browser RPG (`web/`), engine-agnostic JSON content (`content/`), pixel-art assets (`assets/`), and a REST API for hero saves and trial attempt analytics.

## Run Locally (macOS / Linux)

```bash
python3 server/app.py --host 127.0.0.1 --port 8080
```

Then open [http://127.0.0.1:8080](http://127.0.0.1:8080).

### CLI Flags
- `--host` (default: `127.0.0.1`)
- `--port` (default: `8080`)
- `--root` (default: repo root `..`)
- `--db` (default: `<root>/data/pyria.sqlite3`)

## Run Automated Tests

```bash
python3 -m unittest server/test_server.py
```

## REST API
- `GET /api/health` — server health, DB path, and save count
- `GET /api/config` — freshly reads `content/game.json` and `content/catalog.json`
- `GET /api/saves` — list saved heroes (`updated_at DESC`)
- `POST /api/saves` — create a new hero save (`201`)
- `GET /api/saves/<id>` — load a save (`404` if missing)
- `PUT /api/saves/<id>` — update hero state (`200`)
- `DELETE /api/saves/<id>` — remove a save (`200`)
- `POST /api/saves/<id>/attempts` — log a trial attempt (`201`)
- `GET /api/saves/<id>/attempts` — list trial attempts for parent progress insights

> For public production deployment (Cloudflare Workers + Static Assets + D1), see the root [README.md](../README.md).
