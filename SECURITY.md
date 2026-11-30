# Owner access

The application is private: both the board and every API route require an owner session.

Set these environment variables in Vercel before deploying:

- `OWNER_PASSWORD`: a long, unique password for the single owner.
- `AUTH_SECRET`: a random secret with at least 32 characters. Generate it with the command in `.env.example`.

Successful sign-in creates a signed, `HttpOnly`, `Secure` (in production), `SameSite=Strict` session cookie that expires after 30 days. A separate signed CSRF token is kept in a readable cookie only so the browser can send it in `X-CSRF-Token`; each mutating route verifies that header, the token binding to the session, and the request origin.

Failed sign-ins are limited to five attempts per IP address per 15 minutes within an application instance. Because Vercel functions scale horizontally, configure an equivalent Vercel WAF rate-limit rule for `/api/auth/login` before exposing the deployment to the internet. The application-level limit remains useful as a second layer but is not a substitute for an edge-wide limit.
