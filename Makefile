# Runs the app on this machine: the API on port 8000 and the web page on port 5173.
#
#   make start         start the backend and the frontend together; Ctrl-C stops both
#   make start-fresh   the same, after emptying the database and seeding the ten mentors
#
# Needs uv and npm. Settings pass through from the environment, for example
#   DEMO_NOW=2027-03-10T12:00:00Z make start
# and the API's port can be moved with  make start BACKEND_PORT=8010

BACKEND_PORT ?= 8000

.PHONY: start start-fresh start-backend start-frontend seed

start:
	@$(MAKE) --no-print-directory -j2 start-backend start-frontend

# The database is reset before either server starts, whatever -j was given.
start-fresh: seed
	@$(MAKE) --no-print-directory start

# uv installs the backend's packages itself the first time it runs.
start-backend:
	cd backend && uv run uvicorn app.main:app --reload --port $(BACKEND_PORT)

# Vite forwards /api to the backend, so the page and the API share one origin.
start-frontend: frontend/node_modules/.package-lock.json
	cd frontend && API_PROXY_TARGET=http://127.0.0.1:$(BACKEND_PORT) npm run dev

# Drops every table, recreates them and seeds the mentors. Deletes all bookings.
seed:
	cd backend && uv run python -m app.seed

# Installs the frontend's packages the first time, and again when the lock file changes.
# npm writes this file on every install, so it shows when the last one was.
frontend/node_modules/.package-lock.json: frontend/package-lock.json
	cd frontend && npm ci
	@touch $@
