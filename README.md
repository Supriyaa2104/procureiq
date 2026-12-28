# ProcureIQ

ProcureIQ is a procurement and inventory management app for small businesses.

- **Backend:** Django + Django REST Framework + JWT auth (SimpleJWT)
- **Frontend:** React + Vite
- **Database:** PostgreSQL (configured via environment variables)

## Features
- Role-based users (Admin / Owner / Procurement Staff / Cashier)
- Suppliers, quotations, purchase orders (with approval threshold)
- Inventory items with **brand** and **selling price** (brand-based price differentiation)
- Item-dependent brand dropdown (only brands supplying the selected item), with brand-name typo protection
- Stock movement tracking, low-stock alerts, and **automatic stock-in on PO delivery**
- Billing with manual cashier-confirmed payments and a **server-generated PDF invoice** (download, email, or print)
- Supplier payments and analytics dashboards

## Project structure
```text
backend/    # Django API
frontend/   # React (Vite) app
```

## Prerequisites
- Python 3.11+ (recommended)
- Node.js 18+ and npm
- PostgreSQL running locally (or a reachable Postgres instance)

## Backend setup
```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Create your environment file:
```powershell
Copy-Item .env.example .env
```
Edit `backend/.env` with your real DB credentials and a strong `SECRET_KEY`.

Run migrations and start the API:
```powershell
python manage.py migrate
python manage.py runserver
```

Backend runs at `http://127.0.0.1:8000/`.

## Frontend setup
```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Frontend runs at the URL shown by Vite (usually `http://localhost:5173/`).

## Environment variables

### Backend (`backend/.env`)
- `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`
- `SECRET_KEY` (required for real deployments)
- `DEBUG` (`True`/`False`)
- `ALLOWED_HOSTS` (comma-separated)
- `CORS_ALLOWED_ORIGINS` (comma-separated)
- Email: `EMAIL_BACKEND`, `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS`, `EMAIL_USE_SSL`, `DEFAULT_FROM_EMAIL`
- Invoice payment block (placeholders by default): `INVOICE_PAYEE_NAME`, `INVOICE_ESEWA_ID`, `INVOICE_BANK_NAME`, `INVOICE_BANK_ACCOUNT_NAME`, `INVOICE_BANK_ACCOUNT_NO`, `INVOICE_QR_TEXT`

### Frontend (`frontend/.env`)
- `VITE_API_BASE_URL` (default: `http://127.0.0.1:8000/api`)

## Notes
- The `backend/.env` file contains secrets and should never be committed. Use `backend/.env.example` as the template.
- A purchase order at/above the approval threshold must be approved by an Owner/Admin before it can be confirmed; marking a linked PO **DELIVERED** records one stock-in movement.
- Payments are confirmed manually by a Cashier/Admin via **Record Payment** (Cash / Card / eSewa / Bank Transfer), which automatically sets `UNPAID` → `PARTIAL` → `PAID`. No payment gateway is integrated; the QR and eSewa/bank details are configurable placeholders shown only when a balance is due.
- Invoice: open a bill to **Download PDF Invoice** (server-generated), **Email Invoice** (PDF attachment; console backend in development), or **Print**.

## Useful commands
```powershell
# Backend
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver

# Frontend
npm run dev
npm run build
```


