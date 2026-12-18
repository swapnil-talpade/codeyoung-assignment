# Trial class booking

A web app where a parent in the US or UK books a free one-hour trial class, and the system assigns one of ten mentors in India. Each side sees the class on their own clock. Clock changes come from the IANA time zone database, never from a fixed offset. No mentor gets more than two classes in a day, even when two parents book at the same moment.

<table>
  <tr>
    <td width="33%" valign="top">
      <img src="docs/screenshots/booking-full-time.png" alt="The booking page in New York time. Several afternoon times are marked Full, and a notice under the 4:00 PM time offers the three nearest open times.">
      <br>Choosing a time. 4:00 PM is full, so the page offers the nearest open times.
    </td>
    <td width="33%" valign="top">
      <img src="docs/screenshots/confirmation.png" alt="The confirmation page: Thursday 11 March, 2:00 PM to 3:00 PM New York time, the mentor's name, the same class as 12:30 AM on Friday in India, and the class link.">
      <br>The confirmation, with the class on the parent's clock and on the mentor's.
    </td>
    <td width="33%" valign="top">
      <img src="docs/screenshots/mentor-dashboard.png" alt="A mentor's dashboard in India time. Friday 12 March shows 2 of 2, full, with two classes, each giving the parent's local time underneath.">
      <br>The mentor's dashboard, in India time, with each day counted against the cap.
    </td>
  </tr>
</table>

The pictures were taken with the app's clock set to 10 March 2027, as described under [See a clock change](#see-a-clock-change).

## Run it

You need:

- [uv](https://docs.astral.sh/uv/) for the backend, which needs Python 3.11 or later
- Node.js 22.22 or later on an even-numbered release (22, 24 or 26), with npm. This is what the frontend's dependencies ask for between them
- `make`, which is optional

It was developed with Python 3.13, Node 24 and uv 0.13 on macOS.

```sh
make start
```

| Open | At |
| --- | --- |
| Parent booking | http://localhost:5173 |
| Mentor dashboard | http://localhost:5173/mentor |
| API documentation (Swagger UI) | http://127.0.0.1:8000/docs |

The first run installs both sets of dependencies, creates the SQLite file at `backend/data/bookings.db`, and seeds ten mentors. Ctrl+C stops both servers.

| Command | What it does |
| --- | --- |
| `make start` | Starts the API on port 8000 and the app on port 5173 |
| `make start-fresh` | Deletes every booking, reseeds the mentors, then starts both |
| `make seed` | Only the reset |
| `make start BACKEND_PORT=8010` | Uses another port for the API when 8000 is taken |

Without `make`, use two terminals:

```sh
# Terminal 1: the API, on http://127.0.0.1:8000
cd backend
uv run uvicorn app.main:app --reload --port 8000
```

```sh
# Terminal 2: the app, on http://localhost:5173
cd frontend
npm ci
npm run dev
```

## Try it

1. **Book a class.** Open http://localhost:5173. Your time zone is detected from the browser. Change it in the picker and the same classes are relabelled for the new zone. Choose a day and a time, fill in the form, and book.
2. **Read the confirmation.** It shows the class in the parent's zone, the same class on the mentor's clock in India, and the class link. The page has its own address, so it survives a refresh. The terminal running the API prints the two messages a real system would send, one written for the parent's zone and one for the mentor's.
3. **Book again with the same email.** It is refused, because one email can hold one upcoming class. Use a different email for the next steps.
4. **Fill a time.** Book the same time under different emails. Each booking takes one of the mentors who teach then, so after two to four bookings, depending on the shift and the weekday, the time reads "Full". Selecting it shows the nearest open times.
5. **Reach the daily cap.** Each mentor on a shift can take two classes that day. Once those are used, every other time in the shift reads "Full" as well. The first picture above shows this: eight bookings at 2:00 PM and 3:00 PM used up four mentors, so 4:00 PM, 5:00 PM and 6:00 PM are full with no class in them.
6. **Open the mentor dashboard.** Go to http://localhost:5173/mentor and choose the mentor named on the confirmation. Classes are listed by India date, each with the parent's local time under it, and each day is counted against the cap of two.

### See a clock change

A parent can book up to 14 days ahead, so in most weeks no clock change is in view. `DEMO_NOW` starts the app's clock at an instant you choose, and it runs on from there:

```sh
DEMO_NOW=2027-03-10T12:00:00Z make start-fresh
```

| Choose | What you see |
| --- | --- |
| New York, Saturday 13 March | 16 times, from 8:00 AM to 11:00 PM |
| New York, Sunday 14 March | 15 times, from 9:00 AM. The day is 23 hours long. From here on every class is an hour later on the parent's clock, because the mentors' hours in India did not move |
| London | No change on any day. The UK changes on 28 March, two weeks after the US |
| Phoenix | No change on any day. Arizona keeps one offset all year |

```sh
DEMO_NOW=2027-10-25T12:00:00Z make start-fresh
```

| Choose | What you see |
| --- | --- |
| London, Sunday 31 October | 1:00 AM is listed twice, as "1:00 AM BST" and "1:00 AM GMT". They are two classes an hour apart, and each can be booked |
| Dublin, Sunday 31 October | The same pair, as "1:00 AM IST" and "1:00 AM GMT". IST here is Irish Standard Time, not India's, which is why the confirmation gives the place and the UTC offset as well as the abbreviation |

Use `start-fresh` when you change the clock. Bookings made under one clock stay in the database, and under the other they are far in the future or long past.

## Configuration

Nothing needs to be set to run the app. Every setting is an environment variable with a default in [backend/app/config.py](backend/app/config.py). No `.env` file is read.

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///<repo>/backend/data/bookings.db` | The SQLite file. It is created on first start, and it must be a SQLite URL |
| `SLOT_MINUTES` | `60` | Length of a class, and the spacing of start times |
| `MIN_NOTICE_MINUTES` | `120` | How soon before its start a class can still be booked |
| `HORIZON_DAYS` | `14` | How far ahead a class can be booked |
| `MAX_CLASSES_PER_DAY` | `2` | Classes per mentor per India date. Only 1 or 2 is accepted, because the database constraint behind the cap allows two seats |
| `DEMO_NOW` | not set | An ISO 8601 instant with an offset, such as `2027-03-10T12:00:00Z`. The clock starts there |
| `CLASS_LINK_BASE` | `https://meet.codeyoung.example/trial` | Start of the dummy class link. A random token is added to it |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated origins allowed to call the API from a browser. The dev server forwards `/api` itself, so this matters only when the app is served from somewhere else |
| `API_PROXY_TARGET` | `http://127.0.0.1:8000` | Read by the frontend: where the dev server forwards `/api` |
| `BACKEND_PORT` | `8000` | Read by the Makefile, which also points the frontend at that port |

Set a variable in front of the command:

```sh
MIN_NOTICE_MINUTES=0 HORIZON_DAYS=7 make start
```

The words on the pages ("One hour", "the next two weeks") are written for the default class length and horizon.

## Seed data

Ten mentors, all in `Asia/Kolkata`, each working six days a week. The three shifts together cover 13:00 to 05:00 UTC, which is 8:00 AM to midnight in New York and 1:00 PM to 5:00 AM in London in winter. Shifts are cut at midnight in India, so every class in a shift falls on one India date and the daily cap never splits a shift.

| # | Mentor | Shift in India (IST) | Same hours in UTC | Day off |
| --- | --- | --- | --- | --- |
| 1 | Priya Sharma | 18:30 to 00:30 | 13:00 to 19:00 | Sunday |
| 2 | Arjun Mehta | 18:30 to 00:30 | 13:00 to 19:00 | Wednesday |
| 3 | Kavya Nair | 18:30 to 00:30 | 13:00 to 19:00 | Friday |
| 4 | Ananya Iyer | 00:30 to 05:30 | 19:00 to 00:00 | Sunday |
| 5 | Rohan Desai | 00:30 to 05:30 | 19:00 to 00:00 | Monday |
| 6 | Meera Pillai | 00:30 to 05:30 | 19:00 to 00:00 | Tuesday |
| 7 | Vikram Rao | 00:30 to 05:30 | 19:00 to 00:00 | Saturday |
| 8 | Sneha Kulkarni | 05:30 to 10:30 | 00:00 to 05:00 | Monday |
| 9 | Aditya Joshi | 05:30 to 10:30 | 00:00 to 05:00 | Thursday |
| 10 | Ishita Banerjee | 05:30 to 10:30 | 00:00 to 05:00 | Saturday |

The day off is the India weekday on which the shift would start. The mentors are defined in [backend/app/seed.py](backend/app/seed.py).

The app seeds itself on first start, when the mentors table is empty. To reset, run `make seed`, or `uv run python -m app.seed` in `backend/`. This drops every table, so all bookings are deleted. If the database file was made by a different version of the code, the API refuses to start and tells you to run the same command.

## Tests

```sh
cd backend
uv run pytest                  # 609 tests, about 3 seconds
uv run ruff check .            # lint
uv run ruff format --check .   # formatting
```

```sh
cd frontend
npm test                       # 138 tests
npm run typecheck
npm run lint
npm run build
```

| Tests | What they cover |
| --- | --- |
| `backend/tests/unit` | Time zone conversion, slot generation and the assignment rule, as plain function calls with fixed dates. One set runs nine zones (five US zones, Honolulu, London, Dublin, Kolkata) through the days around all four 2027 clock changes |
| `backend/tests/api` | Every endpoint through FastAPI's test client, with a temporary database and a fixed clock: the happy path, each error code, a replayed request, the one-class-per-email rule, and the mentor schedule |
| `backend/tests/concurrency` | Real threads against a database file. Twenty parents race for the last seat and exactly one wins. A random storm of bookings never leaves a mentor double-booked or over the cap. Direct inserts check that each database constraint rejects the row it exists to reject |
| `frontend/src/**/*.test.ts(x)` | Each screen with a mocked `fetch`: loading states, the timetable, the full-time notice, form validation, every booking error and its recovery, the confirmation, the mentor dashboard |

There are no browser end-to-end tests in the repository, and no load tests.

## API

The interactive documentation is at http://127.0.0.1:8000/docs while the API is running, with every schema and a "Try it out" button. The raw OpenAPI document is at `/openapi.json`.

| Method and path | What it does |
| --- | --- |
| `GET /api/slots?tz=America/New_York` | Bookable times grouped by the parent's local date. `from` and `to` (`YYYY-MM-DD`) are optional. Each slot is `available` or `full` |
| `POST /api/bookings` | Books a time. The server assigns the mentor. Needs an `Idempotency-Key` header |
| `GET /api/bookings/{id}` | One booking, for its confirmation page |
| `GET /api/mentors` | The mentor roster |
| `GET /api/mentors/{mentor_id}/bookings` | A mentor's classes grouped by India date, with each day's count against the cap. `from` and `to` are optional |
| `GET /api/health` | Liveness check |

Fields ending in `_utc` are instants. Fields ending in `_local` are the same instants already converted for display, with their offset. The browser sends back the `start_utc` of the slot the parent chose, never a wall-clock time.

A booking request, sent with the clock at `DEMO_NOW=2027-03-10T12:00:00Z`:

```http
POST /api/bookings
Content-Type: application/json
Idempotency-Key: 3f6c2a1e-9d4b-4c8a-b7e2-5a1d0c9e8f37

{
  "start_utc": "2027-03-12T22:00:00Z",
  "parent": {
    "name": "Dana Whitfield",
    "email": "dana@example.com",
    "timezone": "America/New_York"
  },
  "child": { "name": "Leo", "grade": 5 }
}
```

`start_utc` must be a time that `GET /api/slots` lists as available. `grade` is optional, from 1 to 12. The key is 8 to 128 letters, digits, `-` or `_`, and a UUID fits. The answer is `201 Created`:

```json
{
  "id": "bk_e8vKgAL1XHsamegH",
  "status": "CONFIRMED",
  "start_utc": "2027-03-12T22:00:00Z",
  "end_utc": "2027-03-12T23:00:00Z",
  "class_link": "https://meet.codeyoung.example/trial/tVbiWRNyWn04gdVL",
  "parent": { "name": "Dana Whitfield", "email": "dana@example.com" },
  "child": { "name": "Leo", "grade": 5 },
  "mentor": { "name": "Ananya Iyer", "bio": "Teaches Scratch and Python to ages 8 to 14." },
  "parent_time": {
    "timezone": "America/New_York",
    "start_local": "2027-03-12T17:00:00-05:00",
    "end_local": "2027-03-12T18:00:00-05:00",
    "tz_abbr": "EST",
    "end_tz_abbr": "EST",
    "utc_offset": "-05:00"
  },
  "mentor_time": {
    "timezone": "Asia/Kolkata",
    "start_local": "2027-03-13T03:30:00+05:30",
    "end_local": "2027-03-13T04:30:00+05:30",
    "tz_abbr": "IST",
    "end_tz_abbr": "IST",
    "utc_offset": "+05:30"
  },
  "created_at_utc": "2027-03-10T12:00:00Z"
}
```

Sending the same request again with the same key returns `200 OK` and the same booking, so a retry after a lost connection cannot book twice.

Every error has one shape, and its `message` is written for the parent. This is the answer to a start time of 22:30, which is not on the hour:

```json
{
  "error": {
    "code": "SLOT_NOT_BOOKABLE",
    "message": "That time can no longer be booked. Please choose another time.",
    "details": { "reason": "off_grid" }
  }
}
```

| Code | Status | When |
| --- | --- | --- |
| `VALIDATION_ERROR` | 422 | A field or parameter is missing or malformed. `details.fields` lists each one |
| `SLOT_NOT_BOOKABLE` | 422 | The time is not on the hour grid, is too soon, or is past the horizon. `details.reason` is `off_grid`, `too_soon` or `too_far` |
| `SLOT_UNAVAILABLE` | 409 | No mentor can take that time. `details.alternatives` holds up to three open slots |
| `ALREADY_BOOKED` | 409 | The email already has an upcoming class |
| `IDEMPOTENCY_KEY_REUSED` | 422 | The key was already used for a different slot or email |
| `BOOKING_NOT_FOUND`, `MENTOR_NOT_FOUND` | 404 | No booking or mentor has that id |
| `BUSY` | 503 | The database write lock was not obtained within 5 seconds. Retry with the same key |
| `NOT_FOUND`, `METHOD_NOT_ALLOWED` | 404, 405 | An unknown route, or the wrong method |
| `INTERNAL_ERROR` | 500 | Anything unexpected |

## How it is built

The design rests on six rules:

1. **Instants are stored in UTC, and zones as IANA names** such as `America/New_York`. No offset or abbreviation is stored or computed with.
2. **The server does every time zone conversion**, with Python's `zoneinfo` and a `tzdata` version pinned in `uv.lock`. The browser displays what it is given, so one time zone database decides everything.
3. **Parents choose instants, never wall-clock times.** A local time that does not exist, or exists twice, cannot be submitted.
4. **The cap of two is counted on the mentor's calendar day in India**, by class start.
5. **The database guarantees the invariants.** Unique indexes make a double-booked mentor or a third class in a day impossible, even if the application check were wrong. A booking is checked, assigned and written inside one `BEGIN IMMEDIATE` transaction, so two parents cannot both read "one seat left".
6. **"Fully booked" is a designed state.** Ten mentors with two classes each is 20 seats a day for about 20 parents a day, so the system runs at capacity.

```text
backend/
  app/
    api/            routes, the error envelope, dependency wiring
    services/       availability, booking, mentor schedule, notifications
    domain/         time zone helpers, slot generation, the assignment rule (pure functions)
    repositories/   all SQL
    models.py  schemas.py  db.py  config.py  seed.py  main.py
  tests/            unit/  api/  concurrency/
frontend/
  src/
    api/                typed client and the error envelope
    components/ui/      the design system; pages are built only from these
    features/booking/   the parent's flow: timetable, form, confirmation
    features/mentor/    the mentor dashboard
    lib/                time formatting and the time zone list
docs/
  tech-design.html      the full design
Makefile
```

The full design is in [docs/tech-design.html](docs/tech-design.html): the data model, the booking lifecycle, the assignment rule, the two concurrency cases as sequence diagrams, every clock-change case worked through with 2027 dates, the screens and their states, and how Calendly, Cal.com and OnceHub handle the same problems. Its section 2 maps each line of the brief to where it is answered. GitHub shows an HTML file as source, so open it from your clone in a browser. Its diagrams load Mermaid from a CDN and need a connection.

## Assumptions and trade-offs

| Decision | Why | What it costs |
| --- | --- | --- |
| No login. A parent is identified by their email | The brief asks for a booking flow, and a parent should not need an account to try a class | Anyone can type anyone's email. The "already booked" answer confirms that an email has a booking, though it gives no details. One visitor can take many seats by inventing addresses |
| The mentor dashboard is open to any visitor | Mentors need to see their classes, and login is out of scope | It shows the parent's name and the child's name and grade. It leaves out the parent's email and the booking id. A real deployment needs mentor login first |
| One upcoming class per email | A trial is a single class, and this stops duplicate bookings | With no cancel flow, a parent who wants another time cannot change it themselves |
| "Per day" is the mentor's calendar day in India, by class start | It is the literal reading of the brief and the easiest to explain to a mentor | A mentor whose hours crossed midnight in India could be given four classes in a row, two on each side of it. The seeded shifts are cut at midnight so this cannot happen |
| No hold on a time while the form is filled in | At about 20 bookings a day a collision is rare, and a hold needs an expiry and cleanup | When two parents send the same last seat, the second is told it has gone and is offered the nearest open times |
| Full times stay visible, marked "Full" | The brief asks for unavailable times to be explained, not hidden | A longer list on a busy day |
| SQLite, with one writer at a time | A reviewer clones and runs with nothing to install, and one writer makes the critical section simple | Not for several API processes on different machines. Every constraint used also exists in PostgreSQL |
| No email is sent. The mentor receives a booking on the dashboard, and both messages are written to the server log | A reviewer can run the app with no mail account or credentials | Nobody is told about a class outside the app, so the parent has to keep the confirmation page's address |
| The mentor with the fewest classes that day is assigned | Spreading classes keeps the most mentors under the cap, which keeps the most times open | It does not look ahead. When mentors' hours differ, it can use up the only mentor who covers another time |
| 60-minute classes, 2 hours of notice, 14 days ahead | Reasonable defaults for a trial | All three are settings |

Left out of this version: cancelling or rescheduling, real email, a calendar file, holding a slot during checkout, mentor time off, and login. The design document lists each one with what is already in place for it.
