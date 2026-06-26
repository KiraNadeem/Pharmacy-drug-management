# PharmaCare — Pharmacy Management System

A full-stack web application for managing the day-to-day operations of a pharmacy. Built with Node.js, Express, and PostgreSQL, with a vanilla JavaScript single-page frontend.

---

## Features

| Module | What it does |
|--------|-------------|
| **Dashboard** | Live stats — revenue, profit, low-stock alerts, expiring batches, recent sales, and Chart.js visualisations |
| **Drug Catalogue** | Add, edit, archive drugs with type, dosage, pricing, and cost price |
| **Inventory** | Track current stock levels; highlights low-stock and expired/expiring batches |
| **Batches** | Manage physical stock batches with expiry dates and opening quantities |
| **Point of Sale** | Cart-based sales flow with discount support, prescription linking, and real-time stock deduction |
| **Customers** | Patient records with contact details and purchase history |
| **Prescriptions** | Link prescriptions to customers and registered doctors |
| **Doctors** | Register and manage doctors (name, specialisation, licence, clinic) |
| **Suppliers** | Supplier directory linked to companies, with contact and bank details |
| **Purchase Orders** | Create and track orders placed to suppliers |
| **Staff Management** | Add staff with roles, manage passwords — manager-only |
| **Reports** | Sales report (date-filtered), inventory summary, profit & loss breakdown |
| **Login Log** | Audit trail of all staff logins |

---

## Tech Stack

**Backend**
- [Node.js](https://nodejs.org) + [Express 5](https://expressjs.com) — HTTP server and routing
- [PostgreSQL](https://www.postgresql.org) (hosted on [Neon](https://neon.tech)) — relational database
- [bcrypt](https://github.com/kelektiv/node.bcrypt.js) — password hashing
- [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken) — JWT-based authentication
- [pg](https://node-postgres.com) — PostgreSQL client for Node.js
- [dotenv](https://github.com/motdotla/dotenv) — environment variable management

**Frontend**
- Vanilla JavaScript (no framework) — single-page application
- [Chart.js](https://www.chartjs.org) — data visualisations
- Plain HTML + CSS — responsive layout

---

## Project Structure

```
pharmacy-app/
├── server/
│   ├── index.js          # Entry point — starts the server, registers all routes
│   ├── db.js             # PostgreSQL connection pool + schema migrations
│   ├── auth.js           # JWT creation, verification, role-based middleware
│   ├── utils.js          # Shared utility helpers
│   └── routes/
│       ├── staff.js          # Login, register staff, password reset
│       ├── drugs.js          # Drug catalogue CRUD
│       ├── inventory.js      # Stock levels and chart data
│       ├── batches.js        # Batch management
│       ├── sales.js          # POS — transaction-safe sale processing
│       ├── customers.js      # Customer records
│       ├── prescriptions.js  # Prescription management
│       ├── doctors.js        # Doctor registry
│       ├── suppliers.js      # Supplier + company management
│       ├── purchaseOrders.js # Purchase order tracking
│       ├── companies.js      # Company records
│       ├── dashboard.js      # Aggregated stats for the dashboard
│       ├── reports.js        # Sales, inventory, and P&L reports
│       ├── inbox.js          # Internal staff messaging
│       └── loginLog.js       # Login audit log
├── public/
│   ├── index.html        # Single HTML page — all tabs rendered here
│   ├── app.js            # All frontend logic — API calls, rendering, charts
│   └── style.css         # Styling
├── .env                  # Secret config (not committed to git)
└── package.json
```

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org) v18 or higher
- A PostgreSQL database (the app is configured for [Neon](https://neon.tech) but any PostgreSQL instance works)

### Installation

1. **Clone the repository**
   ```bash
   git clone <your-repo-url>
   cd pharmacy-app
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Create your `.env` file** in the project root:
   ```env
   DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require
   SESSION_SECRET=your-long-random-secret-here
   PORT=5000
   ```

4. **Start the server**
   ```bash
   # Production
   npm start

   # Development (auto-restarts on file changes)
   npm run dev
   ```

5. **Open the app** at [http://localhost:5000](http://localhost:5000)

The database schema is created automatically on first run — no manual migrations needed.

---

## Demo Credentials

| Email | Password | Role |
|-------|----------|------|
| admin@pharmacy.com | admin123 | Manager |

> The manager role has full access to all tabs and management features. Other roles (pharmacist, technician, cashier) have restricted access.

---

## Authentication & Roles

All API routes require a valid JWT token in the `Authorization: Bearer <token>` header.

After login, the server returns a token that the browser stores and attaches to every subsequent request.

| Role | Access |
|------|--------|
| **Manager** | Full access — all tabs, add/edit/delete staff, view reports, manage doctors |
| **Pharmacist** | Drug catalogue, inventory, prescriptions, customers, POS |
| **Technician** | Inventory, batches, purchase orders, suppliers |
| **Cashier** | POS (sales), customers |

---

## Database Schema (15 Tables)

```
staff           — employees (name, role, email, hashed password)
drug            — drug catalogue (name, type, dosage, price, cost)
inventory       — current stock quantity per drug
batch           — physical stock batches with expiry dates
customer        — patient records
sale            — sale header (who, when, total, payment method)
sale_item       — line items per sale (drug, quantity, price, discount)
prescription    — prescriptions linked to customers and doctors
doctor          — registered doctors (name, specialisation, licence)
supplier        — supplier contacts linked to companies
company         — pharmaceutical companies
purchase_order  — orders placed to suppliers
purchase_item   — line items per purchase order
inbox           — internal messages between staff members
login_log       — audit log of all staff logins
```

Key relationships:
- A **sale** belongs to a **customer** and is served by a **staff** member
- A **sale_item** links a **sale** to a **drug** (and optionally a **batch**)
- A **prescription** belongs to a **customer** and is written by a **doctor**
- A **batch** belongs to a **drug** and tracks expiry
- A **supplier** belongs to a **company**
- A **purchase_item** links a **purchase_order** to a **drug**

---

## API Overview

All endpoints are prefixed with `/api`.

| Endpoint | Description |
|----------|-------------|
| `POST /api/staff/login` | Authenticate and receive a JWT token |
| `GET /api/dashboard/stats` | Aggregated stats for the dashboard |
| `GET/POST /api/drugs` | List or add drugs |
| `GET /api/inventory` | Current stock levels |
| `GET/POST /api/batches` | List or add stock batches |
| `GET/POST /api/customers` | List or add customers |
| `GET/POST /api/sales` | List sales or process a new sale |
| `DELETE /api/sales/:id` | Void a sale (restores stock) |
| `GET/POST /api/prescriptions` | List or add prescriptions |
| `GET/POST /api/doctors` | List or add doctors |
| `GET/POST /api/suppliers` | List or add suppliers |
| `GET/POST /api/purchase-orders` | List or add purchase orders |
| `GET/POST /api/staff` | List or add staff (manager only) |
| `GET /api/reports/sales` | Date-filtered sales report |
| `GET /api/reports/inventory` | Inventory summary and low-stock list |
| `GET /api/reports/profit-loss` | Revenue, COGS, gross profit, margin |
| `GET /api/login-log` | Staff login audit trail |

---

## Security

- Passwords are hashed with **bcrypt** (10 salt rounds) — plain-text passwords are never stored
- Authentication uses signed **JWT tokens** — tokens cannot be forged without the secret key
- Role-based access control enforced on every protected route
- Sales use **database transactions** with `FOR UPDATE` row locks — prevents race conditions and partial data
- Input is sanitised and validated before every database write
- Environment secrets (DB credentials, JWT secret) are kept in `.env` and never hardcoded

---

## License

ISC
