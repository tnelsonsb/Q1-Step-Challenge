# Maui Movement Trail

The Q1 2027 individual steps challenge for Hyatt Regency Maui staff. People report three weekly totals, organizers review and publish on Wednesday, and everyone follows a virtual trail from Wailea to Haleakalā.

Next.js (App Router), TypeScript, and Supabase for Postgres and Auth.

## Run it locally

You need Node 20.9 or newer and Docker.

```sh
npm install
npm run db:start          # local Supabase: applies migrations and the seed
cp .env.example .env.local  # then paste the API_URL and PUBLISHABLE_KEY printed by db:start
npm run dev               # open http://127.0.0.1:3000
```

The app sends no email. People sign in with an email address and a 6-digit PIN. Set a signup code and an organizer with the SQL under [First organizer](#4-set-the-signup-code-and-first-organizer), run against the local database:

```sh
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres
```

`npm run db:reset` rebuilds the local database. `npm run db:stop` stops it. If your network blocks Supabase's default image registry, set `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io` first.

## Checks

| Command | What it covers | Needs |
| --- | --- | --- |
| `npm run lint`, `npm run typecheck`, `npm run build` | Static checks and production build | Node |
| `npm test` | Number input, PIN rules, dates, CSV | Node |
| `npm run test:db` | Scoring, calendar, deadlines, publishing, prizes, access rules, and that installing leaves other tools untouched | Local database |
| `npm run test:e2e` | Sign-in through finale at phone width, with accessibility checks | Local database and a build |

Database tests run in a transaction that is rolled back. **Browser tests erase the local challenge data** and freeze the challenge clock while they run. Both refuse any database that is not on this machine. If a browser run is killed partway, run `npm run db:reset` to restore the clock. On a new machine, run `npx playwright install chromium` once.

After changing a migration, run `npm run db:reset && npm run db:types`. `db:types` needs the `postgres-meta` image.

## Hosted setup

### 1. Install the database

Everything lives in two schemas, `trail` and `trail_private`, so the app can share a Supabase project with other tools or have one to itself. It is set up to share the **Expense Tracker** project.

Install first, then expose, in this order. Exposing a schema that does not exist stops the API for the whole project.

1. In the SQL editor, run each file in `supabase/migrations` in name order, then `supabase/seed.sql`. Every migration records itself in `trail_private.schema_migrations` and fails harmlessly if run twice. The seed never overwrites organizer edits.
2. Under the project's Data API settings, add `trail` to the exposed schemas. Leave the others as they are, and never add `trail_private`.

**In a shared project, do not run `supabase db push`, `supabase db reset --linked` or `supabase config push` from this repo.** A reset erases every tool in the project, and a push mixes this app into the other tools' migration history. Run new migration files in the SQL editor instead.

Two things to keep in mind while sharing:

- Staff accounts count as `authenticated` for the whole project. Never grant another tool's tables or functions to `anon`, `authenticated` or `PUBLIC` without row level security that keeps staff out.
- The Free plan has no automatic backups. After each Wednesday publish, save a copy: `pg_dump "$DATABASE_URL" -n trail -n trail_private -n auth -Fc -f trail-backup.dump`. It contains staff emails, so store it privately.

To move to a dedicated project later, run the same two steps there, before staff sign up if possible. Accounts and reports would otherwise need to be moved too.

### 2. Configure sign-in

People sign in with an email and a 6-digit PIN, which Supabase stores as a hashed password. No email is sent, so there is no sender or domain to set up. In the Supabase dashboard, under Authentication:

- **Email provider.** Keep email enabled and allow new signups. Turn **Confirm email off**. Leave the minimum password length at 6 and require no particular characters.
- **Rate limits.** The sign-up and sign-in limit is per IP address and is the main defence against PIN guessing. Raise it only if staff on shared hotel Wi-Fi are blocked on launch day, then lower it again.
- **If the project is shared,** these settings apply to every tool in it that uses Supabase sign-in, and the People page would list and could delete that tool's accounts too. Move one of them to its own project first.

Nothing proves that a person owns the address they typed. The staff code keeps strangers out, organizers can remove an account under **People**, and prize winners are checked before an award is recorded. Use a signup code that is hard to guess.

### 3. Deploy the app

Deploy to any Next.js host with the two variables from `.env.example`: the project URL and the publishable key. They are built into the browser bundle, so rebuild after changing them. The app uses no secret key. Keep the database password out of the host's settings.

### 4. Set the signup code and first organizer

Set the code, then have the organizer join on the site like anyone else. Run each line in the Supabase SQL editor:

```sql
select trail_private.set_signup_code('choose-a-code');       -- 8 to 64 characters
select trail_private.grant_organizer('person@example.com');  -- trail_private.revoke_organizer() removes access
```

The second line replaces their PIN with a generated password and shows it once. Save it in a password manager, then sign in with **Organizer? Use a password**. If it is lost, run the line again for a new one.

After that, organizers can change the code under Organizer > Settings. Organizers who also want to compete use **Join as a participant too**.

### 5. Choose the launch date

The default is Monday, January 4, 2027. To start January 11 instead, use Organizer > Settings, or:

```sql
update trail.challenge_config set launch_date = '2027-01-11';
```

Stops keep their dates, so January 11 starts at Kāʻanapali. Both options end March 28 with eight prizes. Settings locks the date after the first report.

## Looking after people

Under **Organizer > People** you can copy everyone's email for updates, give someone a new PIN, fix a display name, or remove an account. Someone with no reports is deleted, which frees their email. Otherwise their access ends and their reports are excluded, and you can restore them later.

## The Wednesday cycle

1. Open **Organizer**. Last week says *Ready to review* once Tuesday ends, Hawaiʻi time.
2. Check the reports. Correct or exclude any that are wrong, with a reason. Every change is logged.
3. Select **Publish**. Pressing it twice is harmless.
4. In a prize week, download the eligible entries and draw a winner with one ticket per entry (one at 35,000 credited steps, two at 60,000, three at 90,000). Check their tracker summary, then record them. If they cannot be verified, draw again before recording. If the report itself was invalid, exclude it and republish first.
5. If you correct a report after publishing, the standings stay as they were until you **Republish** with a reason. Recorded awards are kept. Void one, with a reason, to replace it.

**Finale, Wednesday, March 31.** Publish every week, including the last. Under Organizer > Finale, record the highest-total certificate first. If there is a tie, draw from the leaders shown. The consistency drawing then opens without that winner. Weight it by the ticket counts, then record the result.

## How it fits together

- **Rules live in Postgres.** `supabase/migrations` holds scoring, Hawaiʻi-time deadlines, publishing and prize pools. The app displays what the database returns.
- **Standings are a snapshot.** Publishing copies reviewed scores into `published_results`. Weekly and season views, entries and prize pools read only from there.
- **Access.** Signed-in users can only read tables, limited by row level security. All writes go through functions that take identity from the session and check the role. Organizer roles are in the `trail_private` schema, which the API does not expose.
- **Advisor warnings.** Supabase's security advisor may flag the `SECURITY DEFINER` functions in `trail`. That is intentional: each checks its caller, and `tests/db/access.test.ts` covers them.

Assumptions worth knowing: one winner per weekly prize, ties rank 1, 1, 3, display names are unique, weekly entries are capped at 1,000,000 steps and 10,080 minutes per activity to catch typing mistakes, and corrections open only after the reporting deadline.
