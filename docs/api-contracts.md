# FlowForge API Contracts — Authentication (`/auth`)

**Base URL:** `http://localhost:5000`

---

## 1. Register User
* **Endpoint:** `POST /auth/register`
* **Auth Required:** No

**Request Body (`application/json`):**
```json
{
  "name": "Pawni",
  "email": "pawni@test.com",
  "password": "Password123"
}