import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';

import { loadEnvConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { PairingCode } from '../src/models/PairingCode.js';
import {
  ExtensionDevice,
  toSafeExtensionDevice,
} from '../src/models/ExtensionDevice.js';

function newObjectId() {
  return new mongoose.Types.ObjectId().toString();
}

function createIsolatedStores() {
  const users = [];
  const sessions = [];
  const pairingCodes = [];
  const extensionDevices = [];
  const jobs = [];
  const contacts = [];

  const authStore = {
    async findUserByEmail(email) {
      return users.find((u) => u.email === email) || null;
    },
    async findUserById(userId) {
      return users.find((u) => u.id === String(userId)) || null;
    },
    async createUser({ name, email, passwordHash }) {
      const now = new Date();
      const user = {
        id: newObjectId(),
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
        id: newObjectId(),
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
      return session;
    },
    async revokeSessionByTokenHash(tokenHash, reason = 'logout') {
      const session = sessions.find(
        (s) => s.tokenHash === tokenHash && s.revokedAt === null
      );
      if (!session) return null;
      session.revokedAt = new Date();
      session.revokedReason = reason;
      return session;
    },
    async revokeSessionFamily(familyId, reason = 'reuse_detected') {
      for (const s of sessions) {
        if (s.familyId === familyId && s.revokedAt === null) {
          s.revokedAt = new Date();
          s.revokedReason = reason;
        }
      }
    },
  };

  const extensionStore = {
    pairingCodes,
    extensionDevices,
    async findUserById(userId) {
      return users.find((u) => u.id === String(userId)) || null;
    },
    async revokePendingPairingCodesForUser(userId) {
      for (const code of pairingCodes) {
        if (
          code.userId === String(userId) &&
          code.usedAt === null &&
          code.revokedAt === null
        ) {
          code.revokedAt = new Date();
        }
      }
    },
    async createPairingCode(data) {
      const now = new Date();
      const record = {
        id: newObjectId(),
        ...data,
        userId: String(data.userId),
        usedAt: null,
        usedByDeviceId: null,
        revokedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      record._id = record.id;
      pairingCodes.push(record);
      return record;
    },
    async consumePairingCode(codeHash, deviceId, now = new Date()) {
      const record = pairingCodes.find(
        (c) =>
          c.codeHash === codeHash &&
          c.usedAt === null &&
          c.revokedAt === null &&
          new Date(c.expiresAt) > now
      );
      if (!record) return null;
      record.usedAt = now;
      record.usedByDeviceId = deviceId;
      return record;
    },
    async revokeActiveDevicesByDeviceId(userId, deviceId, reason = 're_paired') {
      for (const d of extensionDevices) {
        if (
          d.userId === String(userId) &&
          d.deviceId === deviceId &&
          d.revokedAt === null
        ) {
          d.revokedAt = new Date();
          d.revokedReason = reason;
        }
      }
    },
    async createExtensionDevice(data) {
      const now = new Date();
      const device = {
        id: newObjectId(),
        ...data,
        userId: String(data.userId),
        revokedAt: null,
        revokedReason: null,
        replacedByTokenHash: null,
        createdAt: now,
        updatedAt: now,
      };
      device._id = device.id;
      extensionDevices.push(device);
      return device;
    },
    async findDeviceByTokenHash(tokenHash) {
      return extensionDevices.find((d) => d.tokenHash === tokenHash) || null;
    },
    async findActiveDeviceById(deviceRecordId) {
      const now = new Date();
      return (
        extensionDevices.find(
          (d) =>
            d.id === String(deviceRecordId) &&
            d.revokedAt === null &&
            new Date(d.expiresAt) > now
        ) || null
      );
    },
    async markDeviceTokenRotated(deviceRecordId, replacedByTokenHash) {
      const device = extensionDevices.find(
        (d) => d.id === String(deviceRecordId) && d.revokedAt === null
      );
      if (!device) return null;
      device.revokedAt = new Date();
      device.revokedReason = 'rotated';
      device.replacedByTokenHash = replacedByTokenHash;
      return device;
    },
    async touchDeviceLastUsed(deviceRecordId) {
      const device = extensionDevices.find(
        (d) => d.id === String(deviceRecordId) && d.revokedAt === null
      );
      if (device) {
        device.lastUsedAt = new Date();
      }
    },
    async listActiveDevicesForUser(userId) {
      const now = new Date();
      return extensionDevices
        .filter(
          (d) =>
            d.userId === String(userId) &&
            d.revokedAt === null &&
            new Date(d.expiresAt) > now
        )
        .sort(
          (a, b) =>
            new Date(b.pairedAt).getTime() - new Date(a.pairedAt).getTime()
        );
    },
    async findDeviceByIdForUser(userId, deviceRecordId) {
      return (
        extensionDevices.find(
          (d) =>
            d.id === String(deviceRecordId) &&
            d.userId === String(userId) &&
            d.revokedAt === null
        ) || null
      );
    },
    async revokeDeviceFamily(familyId, reason = 'revoked_by_user') {
      for (const d of extensionDevices) {
        if (d.familyId === familyId && d.revokedAt === null) {
          d.revokedAt = new Date();
          d.revokedReason = reason;
        }
      }
    },
  };

  const jobStore = {
    jobs,
    async listJobsForUser(userId, { page, limit }) {
      const filtered = jobs.filter((j) => j.userId === String(userId));
      const skip = (page - 1) * limit;
      return {
        jobs: filtered.slice(skip, skip + limit),
        total: filtered.length,
      };
    },
    async findJobByIdForUser(userId, jobId) {
      return (
        jobs.find(
          (j) => j.id === String(jobId) && j.userId === String(userId)
        ) || null
      );
    },
    async findJobByCanonicalUrl(userId, canonicalUrl) {
      if (!canonicalUrl) return null;
      return (
        jobs.find(
          (j) => j.userId === String(userId) && j.canonicalUrl === canonicalUrl
        ) || null
      );
    },
    async createJob(data) {
      const now = new Date();
      const job = {
        id: newObjectId(),
        ...data,
        userId: String(data.userId),
        createdAt: now,
        updatedAt: now,
      };
      job._id = job.id;
      jobs.push(job);
      return job;
    },
  };

  const contactStore = {
    contacts,
    async listContactsForJob(userId, jobId) {
      return contacts.filter(
        (c) => c.userId === String(userId) && c.jobId === String(jobId)
      );
    },
  };

  return { authStore, extensionStore, jobStore, contactStore };
}

function createTestConfig(overrides = {}) {
  return loadEnvConfig({
    NODE_ENV: 'test',
    PORT: '4000',
    MONGODB_URI: 'mongodb://localhost:27017/referralroute-test',
    CORS_ALLOWED_ORIGINS: 'http://localhost:5173',
    JWT_ACCESS_SECRET: 'test-jwt-secret-that-is-over-32-characters-long',
    JWT_EXTENSION_SECRET: 'test-extension-secret-over-32-characters-long',
    BCRYPT_ROUNDS: '8',
    PAIRING_CODE_TTL_SECONDS: '300',
    PAIRING_RATE_LIMIT_WINDOW_MS: '60000',
    PAIRING_RATE_LIMIT_MAX: '25',
    AUTH_RATE_LIMIT_WINDOW_MS: '60000',
    AUTH_RATE_LIMIT_MAX: '100',
    ...overrides,
  });
}

function startTestServer(app) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${address.port}` });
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
    const [nameValue] = header.split(';').map((p) => p.trim());
    const eqIndex = nameValue.indexOf('=');
    const name = nameValue.slice(0, eqIndex);
    jar[name] = decodeURIComponent(nameValue.slice(eqIndex + 1));
  }
  return jar;
}

function sendRequest(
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

async function registerWebsiteUser(baseUrl, { name, email }) {
  const res = await sendRequest(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    body: { name, email, password: 'Password123' },
  });
  assert.equal(res.status, 201);
  return {
    user: res.json.user,
    cookies: {
      rr_access_token: res.cookies.rr_access_token,
      rr_csrf_token: res.cookies.rr_csrf_token,
    },
    csrfToken: res.cookies.rr_csrf_token,
  };
}

describe('Mongoose PairingCode & ExtensionDevice Schemas', () => {
  it('validates PairingCode schema fields and indexes', async () => {
    const bad = new PairingCode({});
    let err = null;
    try {
      await bad.validate();
    } catch (e) {
      err = e;
    }
    assert.ok(err.errors.userId);
    assert.ok(err.errors.codeHash);
    assert.ok(err.errors.expiresAt);

    const indexes = PairingCode.schema.indexes();
    assert.ok(
      indexes.some(([fields, opts]) => fields.codeHash === 1 && opts.unique === true)
    );
    assert.ok(
      indexes.some(
        ([fields, opts]) => fields.expiresAt === 1 && opts.expireAfterSeconds === 0
      )
    );
  });

  it('validates ExtensionDevice schema fields, DTO stripping, and indexes', async () => {
    const bad = new ExtensionDevice({});
    let err = null;
    try {
      await bad.validate();
    } catch (e) {
      err = e;
    }
    assert.ok(err.errors.userId);
    assert.ok(err.errors.deviceId);
    assert.ok(err.errors.tokenHash);
    assert.ok(err.errors.familyId);
    assert.ok(err.errors.expiresAt);

    const valid = new ExtensionDevice({
      userId: new mongoose.Types.ObjectId(),
      deviceId: 'device-uuid-1234',
      deviceName: 'Work Chrome',
      tokenHash: 'sha256-hash-never-exposed',
      familyId: 'family-uuid',
      expiresAt: new Date(Date.now() + 86400000),
    });
    await valid.validate();
    const dto = toSafeExtensionDevice(valid);
    assert.equal(dto.tokenHash, undefined);
    assert.equal(dto.deviceName, 'Work Chrome');

    const indexes = ExtensionDevice.schema.indexes();
    assert.ok(
      indexes.some(([fields, opts]) => fields.tokenHash === 1 && opts.unique === true)
    );
    assert.ok(
      indexes.some(
        ([fields, opts]) => fields.expiresAt === 1 && opts.expireAfterSeconds === 0
      )
    );
  });
});

describe('Phase 1D Secure Extension Pairing Security Tests', () => {
  it('enforces website auth and CSRF on pairing creation and device management', async () => {
    const stores = createIsolatedStores();
    const app = createApp({ config: createTestConfig(), ...stores });
    const { server, baseUrl } = await startTestServer(app);

    try {
      // Unauthenticated attempts
      assert.equal(
        (await sendRequest(`${baseUrl}/api/extension/pairing`, { method: 'POST' }))
          .status,
        401
      );
      assert.equal(
        (await sendRequest(`${baseUrl}/api/extension/devices`)).status,
        401
      );
      assert.equal(
        (
          await sendRequest(`${baseUrl}/api/extension/devices/${newObjectId()}`, {
            method: 'DELETE',
          })
        ).status,
        401
      );

      // Missing CSRF token
      const user = await registerWebsiteUser(baseUrl, {
        name: 'Csrf User',
        email: 'csrf@example.com',
      });
      const noCsrf = await sendRequest(`${baseUrl}/api/extension/pairing`, {
        method: 'POST',
        cookies: user.cookies,
      });
      assert.equal(noCsrf.status, 403);
    } finally {
      await closeTestServer(server);
    }
  });

  it('generates hashed single-use 5-min pairing code, exchanges for extension credentials, and blocks reuse/invalid/expired codes', async () => {
    const stores = createIsolatedStores();
    const app = createApp({ config: createTestConfig(), ...stores });
    const { server, baseUrl } = await startTestServer(app);

    try {
      const user = await registerWebsiteUser(baseUrl, {
        name: 'Pair User',
        email: 'pair@example.com',
      });

      const createRes = await sendRequest(`${baseUrl}/api/extension/pairing`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': user.csrfToken },
        cookies: user.cookies,
        body: { deviceName: 'Office Chrome' },
      });
      assert.equal(createRes.status, 201);
      assert.equal(createRes.json.success, true);
      assert.equal(createRes.json.expiresInSeconds, 300);
      const rawCode = createRes.json.pairingCode;
      assert.match(rawCode, /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

      // Code stored as hash, never plaintext
      assert.equal(stores.extensionStore.pairingCodes.length, 1);
      const storedCode = stores.extensionStore.pairingCodes[0];
      assert.notEqual(storedCode.codeHash, rawCode);
      assert.equal(storedCode.codeHash.length, 64);

      // Invalid code rejected
      const invalidAttempt = await sendRequest(`${baseUrl}/api/extension/pair`, {
        method: 'POST',
        body: {
          pairingCode: 'ZZZZ-ZZZZ-ZZZZ',
          deviceId: 'device-11111111',
          deviceName: 'Chrome',
        },
      });
      assert.equal(invalidAttempt.status, 401);

      // Valid exchange succeeds and marks code consumed
      const pairRes = await sendRequest(`${baseUrl}/api/extension/pair`, {
        method: 'POST',
        headers: {
          Origin: 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        },
        body: {
          pairingCode: rawCode.toLowerCase(),
          deviceId: 'device-11111111',
        },
      });
      assert.equal(pairRes.status, 200);
      assert.equal(
        pairRes.headers['access-control-allow-origin'],
        'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
      );
      assert.equal(pairRes.headers['access-control-allow-credentials'], undefined);
      assert.equal(pairRes.json.success, true);
      assert.ok(pairRes.json.accessToken);
      assert.ok(pairRes.json.refreshToken);
      assert.equal(pairRes.json.user.email, 'pair@example.com');
      assert.equal(pairRes.json.device.deviceName, 'Office Chrome');

      // Reuse of already consumed pairing code MUST fail
      const reuseRes = await sendRequest(`${baseUrl}/api/extension/pair`, {
        method: 'POST',
        body: {
          pairingCode: rawCode,
          deviceId: 'device-22222222',
        },
      });
      assert.equal(reuseRes.status, 401);

      // Expired pairing code MUST fail
      const createRes2 = await sendRequest(`${baseUrl}/api/extension/pairing`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': user.csrfToken },
        cookies: user.cookies,
      });
      assert.equal(createRes2.status, 201);
      // Force expiration in isolated store
      stores.extensionStore.pairingCodes[1].expiresAt = new Date(Date.now() - 1000);
      const expiredRes = await sendRequest(`${baseUrl}/api/extension/pair`, {
        method: 'POST',
        body: {
          pairingCode: createRes2.json.pairingCode,
          deviceId: 'device-33333333',
        },
      });
      assert.equal(expiredRes.status, 401);
    } finally {
      await closeTestServer(server);
    }
  });

  it('enforces brute-force rate limiting on POST /api/extension/pair', async () => {
    const stores = createIsolatedStores();
    const app = createApp({
      config: createTestConfig({ PAIRING_RATE_LIMIT_MAX: '3' }),
      ...stores,
    });
    const { server, baseUrl } = await startTestServer(app);

    try {
      for (let i = 0; i < 3; i++) {
        const res = await sendRequest(`${baseUrl}/api/extension/pair`, {
          method: 'POST',
          body: {
            pairingCode: 'AAAA-BBBB-CCCC',
            deviceId: 'device-bruteforce-1',
          },
        });
        assert.equal(res.status, 401);
      }

      const throttled = await sendRequest(`${baseUrl}/api/extension/pair`, {
        method: 'POST',
        body: {
          pairingCode: 'AAAA-BBBB-CCCC',
          deviceId: 'device-bruteforce-1',
        },
      });
      assert.equal(throttled.status, 429);
    } finally {
      await closeTestServer(server);
    }
  });

  it('supports multiple devices, rotates extension tokens, detects reuse, and enforces immediate revocation', async () => {
    const stores = createIsolatedStores();
    const app = createApp({ config: createTestConfig(), ...stores });
    const { server, baseUrl } = await startTestServer(app);

    try {
      const user = await registerWebsiteUser(baseUrl, {
        name: 'Multi Device User',
        email: 'multi@example.com',
      });

      // Pair Device 1
      const code1 = (
        await sendRequest(`${baseUrl}/api/extension/pairing`, {
          method: 'POST',
          headers: { 'X-CSRF-Token': user.csrfToken },
          cookies: user.cookies,
        })
      ).json.pairingCode;

      const device1Auth = (
        await sendRequest(`${baseUrl}/api/extension/pair`, {
          method: 'POST',
          body: {
            pairingCode: code1,
            deviceId: 'work-laptop-chrome',
            deviceName: 'Work Laptop Chrome',
          },
        })
      ).json;

      // Pair Device 2
      const code2 = (
        await sendRequest(`${baseUrl}/api/extension/pairing`, {
          method: 'POST',
          headers: { 'X-CSRF-Token': user.csrfToken },
          cookies: user.cookies,
        })
      ).json.pairingCode;

      const device2Auth = (
        await sendRequest(`${baseUrl}/api/extension/pair`, {
          method: 'POST',
          body: {
            pairingCode: code2,
            deviceId: 'home-desktop-chrome',
            deviceName: 'Home Desktop Chrome',
          },
        })
      ).json;

      // Website lists both connected devices without exposing tokenHash
      const listRes = await sendRequest(`${baseUrl}/api/extension/devices`, {
        cookies: user.cookies,
      });
      assert.equal(listRes.status, 200);
      assert.equal(listRes.json.devices.length, 2);
      assert.equal(listRes.json.devices[0].tokenHash, undefined);

      // Extension tokens work on /api/extension/status and protected /api/jobs,
      // but CANNOT mint pairing codes or manage devices (privilege separation)
      const status1 = await sendRequest(`${baseUrl}/api/extension/status`, {
        headers: { Authorization: `Bearer ${device1Auth.accessToken}` },
      });
      assert.equal(status1.status, 200);
      assert.equal(status1.json.connected, true);

      const extJobsCreate = await sendRequest(`${baseUrl}/api/jobs`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${device1Auth.accessToken}` },
        body: {
          title: 'Staff Engineer',
          company: 'Anthropic',
          canonicalUrl: 'https://www.linkedin.com/jobs/view/5555555555/',
        },
      });
      assert.equal(extJobsCreate.status, 201);

      const extTryMint = await sendRequest(`${baseUrl}/api/extension/pairing`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${device1Auth.accessToken}` },
      });
      assert.equal(extTryMint.status, 403);

      // Website cookie cannot be passed as extension Bearer token or hit extension-only status
      const websiteTokenAsExt = await sendRequest(
        `${baseUrl}/api/extension/status`,
        {
          headers: { Authorization: `Bearer ${user.cookies.rr_access_token}` },
        }
      );
      assert.equal(websiteTokenAsExt.status, 401);

      // Token rotation on Device 2
      const rotated2 = await sendRequest(`${baseUrl}/api/extension/refresh`, {
        method: 'POST',
        body: {
          refreshToken: device2Auth.refreshToken,
          deviceId: 'home-desktop-chrome',
        },
      });
      assert.equal(rotated2.status, 200);
      assert.notEqual(rotated2.json.refreshToken, device2Auth.refreshToken);

      // Reusing Device 2's old refresh token revokes Device 2's family immediately
      const reuse2 = await sendRequest(`${baseUrl}/api/extension/refresh`, {
        method: 'POST',
        body: {
          refreshToken: device2Auth.refreshToken,
          deviceId: 'home-desktop-chrome',
        },
      });
      assert.equal(reuse2.status, 401);

      const rotated2AfterReuse = await sendRequest(
        `${baseUrl}/api/extension/status`,
        {
          headers: { Authorization: `Bearer ${rotated2.json.accessToken}` },
        }
      );
      assert.equal(rotated2AfterReuse.status, 401);

      // Website revokes Device 1 -> Device 1's ALREADY-ISSUED accessToken fails IMMEDIATELY
      const revokeRes = await sendRequest(
        `${baseUrl}/api/extension/devices/${device1Auth.device.id}`,
        {
          method: 'DELETE',
          headers: { 'X-CSRF-Token': user.csrfToken },
          cookies: user.cookies,
        }
      );
      assert.equal(revokeRes.status, 200);

      assert.equal(
        (
          await sendRequest(`${baseUrl}/api/extension/status`, {
            headers: { Authorization: `Bearer ${device1Auth.accessToken}` },
          })
        ).status,
        401
      );
      assert.equal(
        (
          await sendRequest(`${baseUrl}/api/jobs`, {
            headers: { Authorization: `Bearer ${device1Auth.accessToken}` },
          })
        ).status,
        401
      );
      assert.equal(
        (
          await sendRequest(`${baseUrl}/api/extension/refresh`, {
            method: 'POST',
            body: {
              refreshToken: device1Auth.refreshToken,
              deviceId: 'work-laptop-chrome',
            },
          })
        ).status,
        401
      );
    } finally {
      await closeTestServer(server);
    }
  });

  it('prevents cross-user device revocation and cross-user job access via extension tokens', async () => {
    const stores = createIsolatedStores();
    const app = createApp({ config: createTestConfig(), ...stores });
    const { server, baseUrl } = await startTestServer(app);

    try {
      const userA = await registerWebsiteUser(baseUrl, {
        name: 'Alice',
        email: 'alice-ext@example.com',
      });
      const userB = await registerWebsiteUser(baseUrl, {
        name: 'Bob',
        email: 'bob-ext@example.com',
      });

      // Bob saves a job
      const bobJob = (
        await sendRequest(`${baseUrl}/api/jobs`, {
          method: 'POST',
          headers: { 'X-CSRF-Token': userB.csrfToken },
          cookies: userB.cookies,
          body: { title: 'Bob Secret Job', company: 'SecretCo' },
        })
      ).json.job;

      // Bob pairs an extension
      const bobCode = (
        await sendRequest(`${baseUrl}/api/extension/pairing`, {
          method: 'POST',
          headers: { 'X-CSRF-Token': userB.csrfToken },
          cookies: userB.cookies,
        })
      ).json.pairingCode;

      const bobDevice = (
        await sendRequest(`${baseUrl}/api/extension/pair`, {
          method: 'POST',
          body: { pairingCode: bobCode, deviceId: 'bob-device-01' },
        })
      ).json;

      // Alice pairs an extension
      const aliceCode = (
        await sendRequest(`${baseUrl}/api/extension/pairing`, {
          method: 'POST',
          headers: { 'X-CSRF-Token': userA.csrfToken },
          cookies: userA.cookies,
        })
      ).json.pairingCode;

      const aliceDevice = (
        await sendRequest(`${baseUrl}/api/extension/pair`, {
          method: 'POST',
          body: { pairingCode: aliceCode, deviceId: 'alice-device-01' },
        })
      ).json;

      // Alice cannot revoke Bob's device
      const crossRevoke = await sendRequest(
        `${baseUrl}/api/extension/devices/${bobDevice.device.id}`,
        {
          method: 'DELETE',
          headers: { 'X-CSRF-Token': userA.csrfToken },
          cookies: userA.cookies,
        }
      );
      assert.equal(crossRevoke.status, 404);

      // Alice's extension cannot read Bob's job
      const crossJobRead = await sendRequest(
        `${baseUrl}/api/jobs/${bobJob.id}`,
        {
          headers: { Authorization: `Bearer ${aliceDevice.accessToken}` },
        }
      );
      assert.equal(crossJobRead.status, 404);

      // Invalid extension tokens fail with 401
      assert.equal(
        (
          await sendRequest(`${baseUrl}/api/extension/status`, {
            headers: { Authorization: 'Bearer invalid.extension.jwt' },
          })
        ).status,
        401
      );
    } finally {
      await closeTestServer(server);
    }
  });
});
