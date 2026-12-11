# STUDYHUB 2.0 — AUTHENTICATION API CONTRACT

## 1. Endpoints & Authorization Rules

| Endpoint | Method | Required Auth | Required Role | Description |
| :--- | :--- | :--- | :--- | :--- |
| `/api/auth/status` | GET | Public (Rate-limited) | None | Returns `{ success: true, data: { supabaseConfigured, demoAllowed } }`. |
| `/api/auth/me` | GET | Bearer Token | `student \| teacher \| admin` | Verifies Supabase JWT and returns verified identity, profile, and RBAC permissions. |
| `/api/student/dashboard/overview` | GET | Bearer Token | `student` | Returns verified student metrics, streaks, and active curriculum progress. |
| `/api/learning/subjects` | GET | Bearer Token | `student` | Returns published learning subjects and curriculum catalog. |
| `/api/learning/lessons/:id` | GET | Bearer Token | `student` | Returns published lesson detail and sections. |
| `/api/admin/overview` | GET | Bearer Token | `admin \| super_admin` | Admin overview statistics protected by RBAC permissions middleware. |

---

## 2. Standardized Error Response Structure

All API error responses adhere strictly to the format:
```json
{
  "success": false,
  "error": {
    "code": "TOKEN_EXPIRED | UNAUTHENTICATED | FORBIDDEN | NOT_FOUND | SUPABASE_UNAVAILABLE | INTERNAL_ERROR",
    "message": "Localized Vietnamese description of the error."
  }
}
```

### HTTP Status Code Mapping
- `401`: Missing token (`UNAUTHORIZED`), expired token (`TOKEN_EXPIRED`), or invalid token (`INVALID_TOKEN`).
- `403`: Insufficient permissions (`FORBIDDEN`) or account disabled/suspended (`ACCOUNT_DISABLED`).
- `404`: Resource not found (`NOT_FOUND`).
- `503`: Supabase service unavailable (`SUPABASE_UNAVAILABLE`).
- `500`: Unhandled internal server error (`INTERNAL_ERROR`).
