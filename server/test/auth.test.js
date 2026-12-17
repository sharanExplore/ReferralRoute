import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

import { loadEnvConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { User, toSafeUser } from '../src/models/User.js';
import { RefreshSession } from '../src/models/RefreshSession.js';

function createInMemoryAuthStore() {
  const users = [];
  const sessions = [];

  return {
    users,
    sessions,
    async findUserByEmail(email) {
      return users.find((u) => u.email === email) || null;
    },
    async findUserById(userId) {
      return users.find((u) => u.id === String(userId)) || null;
    },
    async createUser({ name, email, passwordHash }) {
      if (users.some((u) => u.email === email)) {
        const err = new Error('Duplicate email');
        err.code = 11000;
        throw err;
      }
      const now = new Date();
      const user = {
        id: crypto.randomUUID(),
        _id: undefined,
        name,
        email,
        passwordHash,
        createdAt: now,
        updatedAt: now,
      };
      user._id = user.id;
      users.push(user);
      return user;
    },
    async createSession(sessionData) {
      const now = new Date();
      const session = {
        id: crypto.randomUUID(),
        _id: undefined,
        ...sessionData,
        revokedAt: null,
        revokedReason: null,
        replacedByTokenHash: null,
        createdAt: now,
        updatedAt: now,
      };
      session._id = session.id;
      sessions.push(session);
      return session;
    },
    async findSessionByTokenHash(tokenHash) {
      return sessions.find((s) => s.tokenHash === tokenHash) || null;
    },
    async markSessionRotated(sessionId, replacedByTokenHash) {
      const session = sessions.find(
        (s) => s.id === String(sessionId) && s.revokedAt === null
      );
      if (!session) return null;
      session.revokedAt = new Date();
      session.revokedReason = 'rotated';
      session.replacedByTokenHash = replacedByTokenHash;
      session.updatedAt = new Date();
      return session;
    },
    async revokeSessionByTokenHash(tokenHash, reason = 'logout') {
      const session = sessions.find(
        (s) => s.tokenHash === tokenHash && s.revokedAt === null
      );
      if (!session) return null;
      session.revokedAt = new Date();
      session.revokedReason = reason;
      session.updatedAt = new Date();
      return session;
    },
    async revokeSessionFamily(familyId, reason = 'reuse_detected') {
      let modifiedCount = 0;
      for (const s of sessions) {
        if (s.familyId === familyId && s.revokedAt === null) {
          s.revokedAt = new Date();
          s.revokedReason = reason;
          s.updatedAt = new Date();
          modifiedCount++;
        }
      }
      return { modifiedCount };
    },
  };
}

function createTestConfig(overrides = {}) {
  return loadEnvConfig({
    NODE_ENV: 'test',
    PORT: '4000',
    MONGODB_URI: 'mongodb://localhost:27017/referralroute-test',
    CORS_ALLOWED_ORIGINS: 'http://localhost:5173',
    JWT_ACCESS_SECRET: 'test-jwt-secret-that-is-over-32-characters-long',
    ACCESS_TOKEN_TTL: '15m',
    REFRESH_TOKEN_TTL_DAYS: '7',
    COOKIE_SAMESITE: 'lax',
    BCRYPT_ROUNDS: '8',
    AUTH_RATE_LIMIT_WINDOW_MS: '60000',
    AUTH_RATE_LIMIT_MAX: '50',
    ...overrides,
  });
}

function startTestServer(app) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${address.port}`,
      });
    });
    server.on('error', reject);
  });
}

function closeTestServer(server) {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

function parseSetCookies(setCookieHeaders = []) {
  const jar = {};
  for (const header of setCookieHeaders) {
    const parts = header.split(';').map((p) => p.trim());
    const [nameValue, ...attrs] = parts;
    const eqIndex = nameValue.indexOf('=');
    const name = nameValue.slice(0, eqIndex);
    const value = decodeURIComponent(nameValue.slice(eqIndex + 1));
    jar[name] = {
      value,
      raw: header,
      attrs: attrs.map((a) => a.toLowerCase()),
    };
  }
  return jar;
}

function sendJsonRequest(
  urlString,
  { method = 'GET', headers = {}, body, cookies = {} } = {}
) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlString);
    const cookieHeader = Object.entries(cookies)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('; ');

    const payload =
      body !== undefined && typeof body !== 'string'
        ? JSON.stringify(body)
        : body;

    const reqHeaders = {
      ...(payload !== undefined && !headers['Content-Type']
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      ...headers,
    };

    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method,
        headers: reqHeaders,
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {
            // Ignore non-JSON
          }
          resolve({
            status: res.statusCode,
            headers: res.headers,
            cookies: parseSetCookies(res.headers['set-cookie'] || []),
            raw,
            json,
          });
        });
      }
    );
    req.on('error', reject);
    if (payload !== undefined) {
      req.write(payload);
    }
    req.end();
  });
}

describe('Mongoose User & RefreshSession Schemas', () => {
  it('validates User required fields, normalizes email, enforces indexes, and hides passwordHash', async () => {
    const invalidUser = new User({ name: 'A', email: 'bad-email' });
    let validationErr = null;
    try {
      await invalidUser.validate();
    } catch (err) {
      validationErr = err;
    }
    assert.ok(validationErr.errors.name);
    assert.ok(validationErr.errors.email);
    assert.ok(validationErr.errors.passwordHash);

    const validUser = new User({
      name: '  Jane Doe  ',
      email: '  Jane.Doe@Example.COM  ',
      passwordHash: '$2a$10$hashedvalue',
    });
    await validUser.validate();
    assert.equal(validUser.name, 'Jane Doe');
    assert.equal(validUser.email, 'jane.doe@example.com');

    const json = validUser.toJSON();
    assert.equal(json.passwordHash, undefined);
    assert.equal(json._id, undefined);
    assert.ok(json.id);

    const safe = toSafeUser(validUser);
    assert.equal(safe.passwordHash, undefined);
    assert.equal(safe.email, 'jane.doe@example.com');

    const userIndexes = User.schema.indexes();
    assert.ok(
      userIndexes.some(([fields, opts]) => fields.email === 1 && opts.unique === true)
    );
  });

  it('validates RefreshSession fields and required indexes', async () => {
    const invalidSession = new RefreshSession({});
    let err = null;
    try {
      await invalidSession.validate();
    } catch (validationErr) {
      err = validationErr;
    }
    assert.ok(err.errors.userId);
    assert.ok(err.errors.tokenHash);
    assert.ok(err.errors.familyId);
    assert.ok(err.errors.expiresAt);

    const indexes = RefreshSession.schema.indexes();
    assert.ok(
      indexes.some(([fields, opts]) => fields.tokenHash === 1 && opts.unique === true)
    );
    assert.ok(indexes.some(([fields]) => fields.userId === 1));
    assert.ok(indexes.some(([fields]) => fields.familyId === 1));
    assert.ok(
      indexes.some(
        ([fields, opts]) => fields.expiresAt === 1 && opts.expireAfterSeconds === 0
      )
    );
  });
});

describe('Phase 1B Authentication API', () => {
  it('1 & 4. registers a user, hashes password securely, sets HTTP-only cookies, and never exposes passwordHash', async () => {
    const store = createInMemoryAuthStore();
    const app = createApp({ config: createTestConfig(), authStore: store });
    const { server, baseUrl } = await startTestServer(app);

    try {
      const res = await sendJsonRequest(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { Origin: 'http://localhost:5173' },
        body: {
          name: 'Alex Morgan',
          email: 'Alex.Morgan@Example.com',
          password: 'Password123',
        },
      });

      assert.equal(res.status, 201);
      assert.equal(res.json.success, true);
      assert.equal(res.json.user.name, 'Alex Morgan');
      assert.equal(res.json.user.email, 'alex.morgan@example.com');
      assert.equal(res.json.user.passwordHash, undefined);
      assert.equal(res.json.user.password, undefined);

      // Verify password hashing in store
      assert.equal(store.users.length, 1);
      const storedUser = store.users[0];
      assert.notEqual(storedUser.passwordHash, 'Password123');
      assert.match(storedUser.passwordHash, /^\$2[aby]\$/);
      assert.equal(await bcrypt.compare('Password123', storedUser.passwordHash), true);

      // Verify refresh token stored hashed (not raw)
      assert.equal(store.sessions.length, 1);
      const rawRefresh = res.cookies.rr_refresh_token.value;
      assert.notEqual(store.sessions[0].tokenHash, rawRefresh);

      // Verify cookie security attributes
      assert.ok(res.cookies.rr_access_token.attrs.includes('httponly'));
      assert.ok(res.cookies.rr_access_token.attrs.includes('samesite=lax'));
      assert.ok(res.cookies.rr_access_token.attrs.includes('path=/api'));

      assert.ok(res.cookies.rr_refresh_token.attrs.includes('httponly'));
      assert.ok(res.cookies.rr_refresh_token.attrs.includes('samesite=lax'));
      assert.ok(res.cookies.rr_refresh_token.attrs.includes('path=/api/auth'));

      assert.ok(!res.cookies.rr_csrf_token.attrs.includes('httponly'));
      assert.ok(res.cookies.rr_csrf_token.value.length >= 32);
    } finally {
      await closeTestServer(server);
    }
  });

  it('sets Secure flag on cookies in production mode', async () => {
    const store = createInMemoryAuthStore();
    const prodConfig = createTestConfig({ NODE_ENV: 'production' });
    const app = createApp({ config: prodConfig, authStore: store });
    const { server, baseUrl } = await startTestServer(app);

    try {
      const res = await sendJsonRequest(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        body: {
          name: 'Prod User',
          email: 'prod@example.com',
          password: 'Password123',
        },
      });
      assert.equal(res.status, 201);
      assert.ok(res.cookies.rr_access_token.attrs.includes('secure'));
      assert.ok(res.cookies.rr_refresh_token.attrs.includes('secure'));
      assert.ok(res.cookies.rr_csrf_token.attrs.includes('secure'));
    } finally {
      await closeTestServer(server);
    }
  });

  it('2. rejects duplicate email registration (case-insensitive)', async () => {
    const store = createInMemoryAuthStore();
    const app = createApp({ config: createTestConfig(), authStore: store });
    const { server, baseUrl } = await startTestServer(app);

    try {
      const first = await sendJsonRequest(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        body: {
          name: 'First User',
          email: 'dup@example.com',
          password: 'Password123',
        },
      });
      assert.equal(first.status, 201);

      const second = await sendJsonRequest(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        body: {
          name: 'Second User',
          email: '  DUP@EXAMPLE.COM ',
          password: 'Password456',
        },
      });
      assert.equal(second.status, 409);
      assert.equal(second.json.success, false);
      assert.equal(store.users.length, 1);
    } finally {
      await closeTestServer(server);
    }
  });

  it('3. rejects invalid registration data and non-JSON content types', async () => {
    const store = createInMemoryAuthStore();
    const app = createApp({ config: createTestConfig(), authStore: store });
    const { server, baseUrl } = await startTestServer(app);

    try {
      const badPayload = await sendJsonRequest(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        body: {
          name: 'A',
          email: 'not-an-email',
          password: 'short',
        },
      });
      assert.equal(badPayload.status, 400);
      assert.equal(badPayload.json.success, false);
      assert.ok(Array.isArray(badPayload.json.error.details));
      assert.equal(badPayload.json.error.details.length, 3);

      const formSubmission = await sendJsonRequest(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'name=Test&email=test@example.com&password=Password123',
      });
      assert.equal(formSubmission.status, 415);
    } finally {
      await closeTestServer(server);
    }
  });

  it('5 & 6. logs in with valid credentials and returns generic 401 for wrong password or unknown email', async () => {
    const store = createInMemoryAuthStore();
    const app = createApp({ config: createTestConfig(), authStore: store });
    const { server, baseUrl } = await startTestServer(app);

    try {
      await sendJsonRequest(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        body: {
          name: 'Login User',
          email: 'login@example.com',
          password: 'Password123',
        },
      });

      const okLogin = await sendJsonRequest(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        body: {
          email: 'LOGIN@example.com',
          password: 'Password123',
        },
      });
      assert.equal(okLogin.status, 200);
      assert.equal(okLogin.json.success, true);
      assert.equal(okLogin.json.user.email, 'login@example.com');
      assert.ok(okLogin.cookies.rr_access_token.value);
      assert.ok(okLogin.cookies.rr_refresh_token.value);
      assert.equal(store.sessions.length, 2); // Supports multiple active sessions per user

      const wrongPass = await sendJsonRequest(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        body: {
          email: 'login@example.com',
          password: 'WrongPassword1',
        },
      });
      assert.equal(wrongPass.status, 401);
      assert.equal(wrongPass.json.error.message, 'Invalid email or password.');

      const unknownUser = await sendJsonRequest(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        body: {
          email: 'nobody@example.com',
          password: 'Password123',
        },
      });
      assert.equal(unknownUser.status, 401);
      assert.equal(unknownUser.json.error.message, 'Invalid email or password.');
    } finally {
      await closeTestServer(server);
    }
  });

  it('7, 8 & 12. enforces auth on GET /api/auth/me and returns current user when authenticated', async () => {
    const store = createInMemoryAuthStore();
    const app = createApp({ config: createTestConfig(), authStore: store });
    const { server, baseUrl } = await startTestServer(app);

    try {
      const unauth = await sendJsonRequest(`${baseUrl}/api/auth/me`);
      assert.equal(unauth.status, 401);
      assert.equal(unauth.json.success, false);

      const tampered = await sendJsonRequest(`${baseUrl}/api/auth/me`, {
        cookies: { rr_access_token: 'invalid.jwt.token' },
      });
      assert.equal(tampered.status, 401);

      const reg = await sendJsonRequest(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        body: {
          name: 'Current User',
          email: 'me@example.com',
          password: 'Password123',
        },
      });

      const meRes = await sendJsonRequest(
        `${baseUrl}/api/auth/me?userId=spoofed-id`,
        {
          cookies: {
            rr_access_token: reg.cookies.rr_access_token.value,
          },
        }
      );
      assert.equal(meRes.status, 200);
      assert.equal(meRes.json.success, true);
      assert.equal(meRes.json.user.id, reg.json.user.id);
      assert.equal(meRes.json.user.email, 'me@example.com');
      assert.equal(meRes.json.user.passwordHash, undefined);
    } finally {
      await closeTestServer(server);
    }
  });

  it('9 & 10. rotates refresh tokens and detects/revokes reused refresh tokens', async () => {
    const store = createInMemoryAuthStore();
    const app = createApp({ config: createTestConfig(), authStore: store });
    const { server, baseUrl } = await startTestServer(app);

    try {
      const reg = await sendJsonRequest(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        body: {
          name: 'Rotate User',
          email: 'rotate@example.com',
          password: 'Password123',
        },
      });

      const initialRefresh = reg.cookies.rr_refresh_token.value;
      const initialCsrf = reg.cookies.rr_csrf_token.value;

      // CSRF enforcement check on refresh
      const missingCsrf = await sendJsonRequest(`${baseUrl}/api/auth/refresh`, {
        method: 'POST',
        cookies: {
          rr_refresh_token: initialRefresh,
          rr_csrf_token: initialCsrf,
        },
      });
      assert.equal(missingCsrf.status, 403);

      // Valid refresh rotates token
      const refreshed = await sendJsonRequest(`${baseUrl}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': initialCsrf },
        cookies: {
          rr_refresh_token: initialRefresh,
          rr_csrf_token: initialCsrf,
        },
      });
      assert.equal(refreshed.status, 200);
      assert.equal(refreshed.json.success, true);
      assert.equal(refreshed.json.user.email, 'rotate@example.com');

      const rotatedRefresh = refreshed.cookies.rr_refresh_token.value;
      const rotatedCsrf = refreshed.cookies.rr_csrf_token.value;
      assert.notEqual(rotatedRefresh, initialRefresh);
      assert.equal(store.sessions[0].revokedReason, 'rotated');
      assert.ok(store.sessions[0].replacedByTokenHash);
      assert.equal(store.sessions[1].revokedAt, null);
      assert.equal(store.sessions[1].familyId, store.sessions[0].familyId);

      // Reuse of old rotated refresh token triggers family revocation
      const reuseAttempt = await sendJsonRequest(`${baseUrl}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': rotatedCsrf },
        cookies: {
          rr_refresh_token: initialRefresh,
          rr_csrf_token: rotatedCsrf,
        },
      });
      assert.equal(reuseAttempt.status, 401);
      assert.equal(store.sessions[1].revokedReason, 'reuse_detected');

      // Newest token in compromised family is now also rejected
      const followUpWithRotated = await sendJsonRequest(
        `${baseUrl}/api/auth/refresh`,
        {
          method: 'POST',
          headers: { 'X-CSRF-Token': rotatedCsrf },
          cookies: {
            rr_refresh_token: rotatedRefresh,
            rr_csrf_token: rotatedCsrf,
          },
        }
      );
      assert.equal(followUpWithRotated.status, 401);
    } finally {
      await closeTestServer(server);
    }
  });

  it('11. revokes session and clears cookies on logout', async () => {
    const store = createInMemoryAuthStore();
    const app = createApp({ config: createTestConfig(), authStore: store });
    const { server, baseUrl } = await startTestServer(app);

    try {
      const reg = await sendJsonRequest(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        body: {
          name: 'Logout User',
          email: 'logout@example.com',
          password: 'Password123',
        },
      });

      const refreshCookie = reg.cookies.rr_refresh_token.value;
      const csrfCookie = reg.cookies.rr_csrf_token.value;

      const logoutRes = await sendJsonRequest(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': csrfCookie },
        cookies: {
          rr_refresh_token: refreshCookie,
          rr_csrf_token: csrfCookie,
        },
      });

      assert.equal(logoutRes.status, 200);
      assert.equal(logoutRes.json.success, true);
      assert.equal(logoutRes.cookies.rr_access_token.value, '');
      assert.equal(logoutRes.cookies.rr_refresh_token.value, '');
      assert.equal(logoutRes.cookies.rr_csrf_token.value, '');
      assert.equal(store.sessions[0].revokedReason, 'logout');

      // Revoked session cannot refresh
      const refreshAfterLogout = await sendJsonRequest(
        `${baseUrl}/api/auth/refresh`,
        {
          method: 'POST',
          headers: { 'X-CSRF-Token': csrfCookie },
          cookies: {
            rr_refresh_token: refreshCookie,
            rr_csrf_token: csrfCookie,
          },
        }
      );
      assert.equal(refreshAfterLogout.status, 401);
    } finally {
      await closeTestServer(server);
    }
  });

  it('enforces rate limiting on authentication endpoints', async () => {
    const store = createInMemoryAuthStore();
    const limitedConfig = createTestConfig({ AUTH_RATE_LIMIT_MAX: '2' });
    const app = createApp({ config: limitedConfig, authStore: store });
    const { server, baseUrl } = await startTestServer(app);

    try {
      const r1 = await sendJsonRequest(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        body: { email: 'a@example.com', password: 'Password123' },
      });
      assert.equal(r1.status, 401);

      const r2 = await sendJsonRequest(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        body: { email: 'a@example.com', password: 'Password123' },
      });
      assert.equal(r2.status, 401);

      const r3 = await sendJsonRequest(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        body: { email: 'a@example.com', password: 'Password123' },
      });
      assert.equal(r3.status, 429);
      assert.equal(r3.json.success, false);
    } finally {
      await closeTestServer(server);
    }
  });
});
