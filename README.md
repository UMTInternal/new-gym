# Gym Management system

"My Gym" is a full-stack web application built using the MERN (MongoDB, Express, React, Node.js) stack. It is designed to help gym owners and managers manage their gym operations more efficiently.

For more details (architecture, etc...), Check out the project report [here.](https://docs.google.com/document/d/1wtS22mbR2yVoI5TgYi7xYifr6dHjjGycg6LM1OjNwxQ/edit?usp=sharing)

## Features

- User authentication and authorization
- User profile management
- Dashboard to view gym statistics and revenue.
- Manage gym members: auto-generated member ID (MBR-00001), active / inactive / blocked status (blocked
  members cannot check in), contact details, emergency contact, health information, fitness goals,
  body measurements with weight/BMI progress, and private document uploads (ID proofs, medical certificates)
- Member profile page with memberships, payments, measurements, documents and attendance history
- Membership plans (admin): daily, weekly, monthly, quarterly, half-yearly, yearly or custom length;
  standard, personal training, couple, family, student, corporate, trial and custom types; freeze allowance
- Memberships: sell a plan with discount (amount or %) and partial payment, record further payments,
  renew (starts when the current one ends), upgrade/downgrade with credit for unused days, extend,
  freeze/unfreeze within the plan's allowance, transfer to another member, cancel (optionally writing off
  the balance), shared couple/family memberships, one trial per member, and expiring-soon / expired notifications
- Member attendance: quick front-desk check-in by name, CIN or phone (a barcode scanner that types the
  CIN and presses Enter also works), check-out with time spent, daily "checked in / not yet" lists,
  marking past days, per-member history with a 12-week heatmap, and attendance on the dashboard
- Manage gym staff, including adding, editing, and deleting staff members
- Create and manage gym classes, including scheduling and booking
- Accept and manage payments for gym memberships and classes
- Generate reports and export data to CSV (coming soon)
- AI assistant (Google Gemini): a chat button on every page. Staff ask about members, expiring memberships,
  dues, attendance, classes and this month's numbers, limited to what their role may see; members ask about
  their own membership, visits and payments and get workout and nutrition tips. It only reads data, never
  changes it. Health information and phone numbers are never sent to Gemini. Each user gets 20 questions per 5 minutes.

## Technologies Used

- MongoDB for database management
- Express for server-side routing and middleware
- React for building the client-side UI
- Node.js for server-side JavaScript
- Tailwind CSS for responsive design
- Stripe for payment processing (soon)

## Getting Started

To get started with Gym Manager, follow these steps:

1. Clone this repository to your local machine
2. Install the client dependencies using `npm install --legacy-peer-deps`
3. Create a `.env` file in the project root pointing the client at the API:
   `REACT_APP_API_URL=http://localhost:3002`
4. Go to `server` folder, install the dependencies using `npm install`, and copy
   `server/.env.example` to `server/.env` (set `MONGO_URI`, `API_PORT`, `BASE_URL` and `CLIENT_URL`).
   For the AI assistant, also set `GEMINI_API_KEY` (free key from https://aistudio.google.com/apikey);
   `GEMINI_MODEL` is optional (default `gemini-3.5-flash`). Without a key the assistant shows "not set up".
5. Initialise the database (roles + first admin account) with `npm run seed` in the server folder
6. Start the backend server using `npm start` on the server folder
7. Start the development server using `npm start` on the client folder
8. Navigate to `http://localhost:3000` and log in with the seeded admin account
   (`admin` / `admin123` by default; change it via `SEED_ADMIN_*` in `server/.env`)

New staff accounts (receptionists or other admins) are created by an admin on the **Staff accounts** page.
All API routes require the login token; public sign-up only works while the database has no users.

## Testing

Both suites run against the running app (API on `:3002`, client on `:3000`) and the seeded admin account.

- **API tests** (no extra dependencies, Node 18+): `node tests/api.test.mjs`
  Checks every endpoint, validation and error codes, cascade deletes, auth rules and upload limits.
  The records it creates are deleted again.
- **Browser end-to-end tests** (headless Google Chrome): run `npm install --no-save playwright` once, then `node tests/e2e.cjs`
  Drives the real UI: login, sport types, trainers, members with first payment, payments, calendar,
  products, staff accounts and roles, settings. It leaves tagged sample data behind; screenshots of
  failed steps go to `tests/output/`.

## Contributing

If you would like to contribute to our project, please submit a pull request with your changes. We welcome contributions from the community!

## License

This project is licensed under the MIT License.
