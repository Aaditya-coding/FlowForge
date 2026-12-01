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
```

**Success Response (`201 Created`):**
```json
{
  "message": "User registered successfully",
  "token": "<jwt_token>",
  "user": {
    "id": 1,
    "name": "Pawni",
    "email": "pawni@test.com"
  }
}
```

**Error Responses:**
* `400 Bad Request` — `{ "message": "Name, email, and password are required." }`
* `409 Conflict` — `{ "message": "User with this email already exists." }`

---

## 2. Login User
* **Endpoint:** `POST /auth/login`
* **Auth Required:** No

**Request Body (`application/json`):**
```json
{
  "email": "pawni@test.com",
  "password": "Password123"
}
```

**Success Response (`200 OK`):**
```json
{
  "message": "Login successful",
  "token": "<jwt_token>",
  "user": {
    "id": 1,
    "name": "Pawni",
    "email": "pawni@test.com"
  }
}
```

**Error Responses:**
* `400 Bad Request` — `{ "message": "Email and password are required." }`
* `401 Unauthorized` — `{ "message": "Invalid email or password." }`

---

## 3. Logout User
* **Endpoint:** `POST /auth/logout`
* **Auth Required:** No

**Success Response (`200 OK`):**
```json
{
  "message": "Logged out successfully"
}
```

---

## 4. Get Current User
* **Endpoint:** `GET /auth/me`
* **Auth Required:** Yes (`Authorization: Bearer <jwt_token>`)

**Success Response (`200 OK`):**
```json
{
  "user": {
    "id": 1,
    "name": "Pawni",
    "email": "pawni@test.com"
  }
}
```

**Error Responses:**
* `401 Unauthorized` — `{ "message": "No token provided, authorization denied." }` or `{ "message": "Token is not valid." }`

---

## 5. Forgot Password
* **Endpoint:** `POST /auth/forgot-password`
* **Auth Required:** No

**Request Body (`application/json`):**
```json
{
  "email": "pawni@test.com"
}
```

**Success Response (`200 OK`):**
```json
{
  "message": "Password reset instructions sent if the account exists."
}
```

**Error Responses:**
* `400 Bad Request` — `{ "message": "Email is required." }`
* `404 Not Found` — `{ "message": "No account found with that email." }`