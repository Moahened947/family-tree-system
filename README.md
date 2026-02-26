# 🌳 Family Tree System

A full-stack web application for managing and visualizing family trees. Built with **Flask** (Python) on the backend and a vanilla HTML/CSS/JavaScript frontend. Supports multi-user access with role-based authorization, an interactive tree canvas, and a community request workflow.

---

## ✨ Features

### 🔐 Authentication & Roles
| Role | Capabilities |
|------|-------------|
| **Viewer (user)** | Browse the family tree, search members, submit birth/death requests, manage own profile |
| **Admin** | Everything above + add/edit family members, manage user roles, approve or reject requests |
| **Super Admin** | Everything above + delete family members (with their entire descendants) + delete user accounts |

> The **Super Admin** is the account whose credentials are defined in `.env`. Its role cannot be changed by anyone.

### 🌳 Family Tree Canvas
- Interactive, scrollable/zoomable canvas view of the entire family tree
- Color-coded nodes by gender
- Click a member node to view full details (birth year, death year, title, bio)

### 👥 Member Management
- Add, edit, and delete family members (admin+)
- Fields: name, title, gender, birth year, death year, biography, parent link
- Delete cascades to all descendants (super admin only)

### 📋 Request Workflow
- Regular users can submit:
  - **New Birth** — request to add a new member under an existing one
  - **Death Report** — request to record a member's death year
- Admins review, approve (auto-applies the change), or reject requests with optional notes
- Live pending-request badge counter in the admin panel

### 🔍 Search & Filter
- Full-text search by name, title, or biography
- Filter by gender, alive/deceased status, and birth year range

### 👤 User Profile
- Update display name
- Change password (with current-password verification)

---

## 🗂️ Project Structure

```
Family Tree System/
├── app.py               # Flask application — all API routes
├── database.py          # SQLite helpers and table initialization
├── requirements.txt     # Python dependencies
├── .env.example         # Environment variable template
├── Dockerfile           # Docker image definition
├── docker-compose.yml   # Docker Compose service definition
└── static/
    ├── login.html       # Login / Register page
    ├── index.html       # Main family tree app (after login)
    ├── script.js        # Frontend logic (canvas, API calls, UI)
    └── style.css        # Styles and RTL layout
```

---

## 🚀 Quick Start

### Option A — Run Locally (Python)

**Prerequisites:** Python 3.10+

```bash
# 1. Clone the repository
git clone <repo-url>
cd "Family Tree System"

# 2. Create and activate a virtual environment
python -m venv venv
venv\Scripts\activate        # Windows
# source venv/bin/activate   # Linux / macOS

# 3. Install dependencies
pip install -r requirements.txt

# 4. Create your .env file
copy .env.example .env       # Windows
# cp .env.example .env       # Linux / macOS
# Then open .env and fill in your values (see Configuration section below)

# 5. Run the app
python app.py
```

Open **http://localhost:5000** in your browser.

---

### Option B — Run with Docker Compose (Recommended for Production)

**Prerequisites:** Docker + Docker Compose

```bash
# 1. Create your .env file
copy .env.example .env
# Edit .env with your values

# 2. Build and start
docker compose up -d --build

# 3. Check health
docker compose ps
```

The app will be available at **http://localhost:5000**.  
The SQLite database is persisted in the `db_data` Docker volume and survives container restarts.

To stop:
```bash
docker compose down
```

---

## ⚙️ Configuration (`.env`)

Copy `.env.example` to `.env` and set the following variables:

```env
# Secret key used to sign sessions — use a long random string
SECRET_KEY=your_very_long_random_secret_key_here

# Path to the SQLite database file
DB_PATH=family_tree.db

# Super Admin credentials — created automatically on first run
ADMIN_USERNAME=your_admin_username
ADMIN_PASSWORD=your_strong_password
ADMIN_FULLNAME=Administrator Name
```

> ⚠️ **Never commit your `.env` file to version control.** It is listed in `.gitignore`.

---

## 📡 API Reference

All API routes are prefixed with `/api`.

### Auth

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `POST` | `/api/auth/register` | Public | Register a new user account |
| `POST` | `/api/auth/login` | Public | Log in and start a session |
| `POST` | `/api/auth/logout` | User | End the current session |
| `GET`  | `/api/auth/me` | Public | Get the currently logged-in user |
| `GET`  | `/api/auth/profile` | User | Get own profile details |
| `PUT`  | `/api/auth/profile` | User | Update display name |
| `PUT`  | `/api/auth/change-password` | User | Change own password |
| `POST` | `/api/auth/verify-password` | User | Verify current password |

### Family Tree / Members

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET`  | `/api/tree` | User | Get all members (for tree rendering) |
| `GET`  | `/api/members/search` | User | Search & filter members |
| `POST` | `/api/members` | Admin | Add a new member |
| `PUT`  | `/api/members/:id` | Admin | Edit a member |
| `DELETE` | `/api/members/:id` | Super Admin | Delete a member and all descendants |

### Requests Workflow

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `POST` | `/api/requests` | User | Submit a birth or death request |
| `GET`  | `/api/requests/mine` | User | View own submitted requests |
| `GET`  | `/api/requests` | Admin | List all requests (filter by status) |
| `PATCH` | `/api/requests/:id` | Admin | Approve or reject a request |
| `GET`  | `/api/requests/pending-count` | Admin | Get count of pending requests |

### User Management (Admin)

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET`  | `/api/admin/users` | Admin | List all users |
| `DELETE` | `/api/admin/users/:id` | Super Admin | Delete a user account |
| `PATCH` | `/api/admin/users/:id/role` | Admin | Promote or demote a user |

---

## 🗄️ Database Schema

The app uses **SQLite** with three tables:

**`users`** — registered accounts  
**`members`** — family tree entries (self-referencing via `parent_id`)  
**`requests`** — user-submitted birth/death requests pending admin review

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Python 3, Flask 3, Werkzeug |
| Database | SQLite (via Python `sqlite3`) |
| Auth | Flask sessions + Werkzeug password hashing |
| Frontend | HTML5, Vanilla CSS (RTL supported), Vanilla JavaScript |
| Deployment | Docker + Docker Compose, Gunicorn |

---

## 📦 Dependencies

```
flask==3.0.0
flask-cors==4.0.0
werkzeug==3.1.5
gunicorn==21.2.0
python-dotenv==1.0.0
```

---

## 🔒 Security Notes

- Passwords are stored as **bcrypt hashes** (via Werkzeug).
- Sessions are **server-side** and signed with `SECRET_KEY`.
- The super admin account is **immutable** — its role cannot be changed through the UI or API.
- All destructive operations (delete user / delete member) are restricted to the super admin only.
- Set a strong, random `SECRET_KEY` in production (at least 32 characters).

---

## 📝 License

This project is for personal/family use. No license is specified — all rights reserved.
