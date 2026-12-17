import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import mongoose from 'mongoose';

import { loadEnvConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { Job, ALLOWED_JOB_STATUSES, toSafeJob } from '../src/models/Job.js';
import {
  Contact,
  CONTACT_STATUSES,
  toSafeContact,
} from '../src/models/Contact.js';

function newObjectId() {
  return new mongoose.Types.ObjectId().toString();
}

function createIsolatedStores() {
  const users = [];
  const sessions = [];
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

  const jobStore = {
    jobs,
    async listJobsForUser(userId, { page, limit }) {
      const userJobs = jobs
        .filter((j) => j.userId === String(userId))
        .sort((a, b) => {
          const timeDiff =
            new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime();
          if (timeDiff !== 0) return timeDiff;
          return b.id.localeCompare(a.id);
        });
      const skip = (page - 1) * limit;
      return {
        jobs: userJobs.slice(skip, skip + limit),
        total: userJobs.length,
      };
    },
    async findJobByIdForUser(userId, jobId) {
      return (
        jobs.find(
          (j) => j.id === String(jobId) && j.userId === String(userId)
        ) || null
      );
    },
    async findJobByCanonicalUrl(userId, canonicalUrl, excludeJobId = null) {
      if (!canonicalUrl) return null;
      return (
        jobs.find(
          (j) =>
            j.userId === String(userId) &&
            j.canonicalUrl === canonicalUrl &&
            (!excludeJobId || j.id !== String(excludeJobId))
        ) || null
      );
    },
    async createJob(jobData) {
      const now = new Date();
      const job = {
        id: newObjectId(),
        ...jobData,
        userId: String(jobData.userId),
        createdAt: now,
        updatedAt: now,
      };
      job._id = job.id;
      jobs.push(job);
      return job;
    },
    async updateJobForUser(userId, jobId, updates) {
      const job = jobs.find(
        (j) => j.id === String(jobId) && j.userId === String(userId)
      );
      if (!job) return null;
      Object.assign(job, updates, { updatedAt: new Date() });
      return job;
    },
    async deleteJobAndContactsForUser(userId, jobId) {
      const idx = jobs.findIndex(
        (j) => j.id === String(jobId) && j.userId === String(userId)
      );
      if (idx === -1) return null;
      const [deletedJob] = jobs.splice(idx, 1);

      let deletedContactsCount = 0;
      for (let i = contacts.length - 1; i >= 0; i--) {
        if (
          contacts[i].userId === String(userId) &&
          contacts[i].jobId === String(jobId)
        ) {
          contacts.splice(i, 1);
          deletedContactsCount++;
        }
      }
      return { job: deletedJob, deletedContactsCount };
    },
  };

  const contactStore = {
    contacts,
    async listContactsForJob(userId, jobId) {
      return contacts
        .filter(
          (c) => c.userId === String(userId) && c.jobId === String(jobId)
        )
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
    },
    async findContactByIdForUser(userId, contactId) {
      return (
        contacts.find(
          (c) => c.id === String(contactId) && c.userId === String(userId)
        ) || null
      );
    },
    async findContactByProfileUrl(
      userId,
      jobId,
      profileUrl,
      excludeContactId = null
    ) {
      if (!profileUrl) return null;
      return (
        contacts.find(
          (c) =>
            c.userId === String(userId) &&
            c.jobId === String(jobId) &&
            c.profileUrl === profileUrl &&
            (!excludeContactId || c.id !== String(excludeContactId))
        ) || null
      );
    },
    async createContact(contactData) {
      const now = new Date();
      const contact = {
        id: newObjectId(),
        ...contactData,
        userId: String(contactData.userId),
        jobId: String(contactData.jobId),
        createdAt: now,
        updatedAt: now,
      };
      contact._id = contact.id;
      contacts.push(contact);
      return contact;
    },
    async updateContactForUser(userId, contactId, updates) {
      const contact = contacts.find(
        (c) => c.id === String(contactId) && c.userId === String(userId)
      );
      if (!contact) return null;
      Object.assign(contact, updates, { updatedAt: new Date() });
      return contact;
    },
    async deleteContactForUser(userId, contactId) {
      const idx = contacts.findIndex(
        (c) => c.id === String(contactId) && c.userId === String(userId)
      );
      if (idx === -1) return null;
      const [deleted] = contacts.splice(idx, 1);
      return deleted;
    },
  };

  return { authStore, jobStore, contactStore };
}

function createTestConfig() {
  return loadEnvConfig({
    NODE_ENV: 'test',
    PORT: '4000',
    MONGODB_URI: 'mongodb://localhost:27017/referralroute-test',
    CORS_ALLOWED_ORIGINS: 'http://localhost:5173',
    JWT_ACCESS_SECRET: 'test-jwt-secret-that-is-over-32-characters-long',
    BCRYPT_ROUNDS: '8',
    AUTH_RATE_LIMIT_WINDOW_MS: '60000',
    AUTH_RATE_LIMIT_MAX: '100',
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
    const parts = header.split(';').map((p) => p.trim());
    const [nameValue] = parts;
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
            // Non-JSON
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

async function registerUserSession(baseUrl, { name, email }) {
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

describe('Mongoose Job & Contact Schemas', () => {
  it('validates Job schema fields, status enum, DTO transform, and indexes', async () => {
    assert.deepEqual(ALLOWED_JOB_STATUSES, ['Saved']);

    const badJob = new Job({ status: 'Interviewing' });
    let err = null;
    try {
      await badJob.validate();
    } catch (e) {
      err = e;
    }
    assert.ok(err.errors.userId);
    assert.ok(err.errors.title);
    assert.ok(err.errors.company);
    assert.ok(err.errors.status);

    const validJob = new Job({
      userId: new mongoose.Types.ObjectId(),
      title: '  Senior Software Engineer  ',
      company: '  Acme Corp  ',
      canonicalUrl: 'https://www.linkedin.com/jobs/view/3850123456/',
    });
    await validJob.validate();
    const dto = toSafeJob(validJob);
    assert.equal(dto.title, 'Senior Software Engineer');
    assert.equal(dto.company, 'Acme Corp');
    assert.equal(dto.status, 'Saved');
    assert.equal(dto.userId, undefined);

    const indexes = Job.schema.indexes();
    assert.ok(
      indexes.some(([fields]) => fields.userId === 1 && fields.savedAt === -1)
    );
    assert.ok(
      indexes.some(
        ([fields, opts]) =>
          fields.userId === 1 &&
          fields.canonicalUrl === 1 &&
          opts.unique === true
      )
    );
  });

  it('validates Contact schema fields, 4-stage status enum, DTO transform, and indexes', async () => {
    assert.deepEqual(CONTACT_STATUSES, [
      'Not contacted',
      'Messaged',
      'Replied',
      'Referral received',
    ]);

    const badContact = new Contact({ status: 'Hired' });
    let err = null;
    try {
      await badContact.validate();
    } catch (e) {
      err = e;
    }
    assert.ok(err.errors.userId);
    assert.ok(err.errors.jobId);
    assert.ok(err.errors.name);
    assert.ok(err.errors.status);

    const validContact = new Contact({
      userId: new mongoose.Types.ObjectId(),
      jobId: new mongoose.Types.ObjectId(),
      name: '  Alex Smith  ',
      role: '  Staff Engineer  ',
      profileUrl: 'https://linkedin.com/in/alex-smith',
      status: 'Messaged',
    });
    await validContact.validate();
    const dto = toSafeContact(validContact);
    assert.equal(dto.name, 'Alex Smith');
    assert.equal(dto.status, 'Messaged');
    assert.equal(dto.userId, undefined);

    const indexes = Contact.schema.indexes();
    assert.ok(
      indexes.some(([fields]) => fields.userId === 1 && fields.jobId === 1)
    );
    assert.ok(
      indexes.some(
        ([fields, opts]) =>
          fields.userId === 1 &&
          fields.jobId === 1 &&
          fields.profileUrl === 1 &&
          opts.unique === true
      )
    );
  });
});

describe('Phase 1C Jobs & Contacts API', () => {
  it('rejects unauthenticated requests across all job and contact endpoints', async () => {
    const stores = createIsolatedStores();
    const app = createApp({ config: createTestConfig(), ...stores });
    const { server, baseUrl } = await startTestServer(app);
    const sampleId = newObjectId();

    try {
      const checks = [
        sendRequest(`${baseUrl}/api/jobs`),
        sendRequest(`${baseUrl}/api/jobs`, {
          method: 'POST',
          body: { title: 'SWE', company: 'Acme' },
        }),
        sendRequest(`${baseUrl}/api/jobs/${sampleId}`),
        sendRequest(`${baseUrl}/api/jobs/${sampleId}`, {
          method: 'PATCH',
          body: { title: 'Updated' },
        }),
        sendRequest(`${baseUrl}/api/jobs/${sampleId}`, { method: 'DELETE' }),
        sendRequest(`${baseUrl}/api/jobs/${sampleId}/contacts`),
        sendRequest(`${baseUrl}/api/jobs/${sampleId}/contacts`, {
          method: 'POST',
          body: { name: 'Jane' },
        }),
        sendRequest(`${baseUrl}/api/contacts/${sampleId}`, {
          method: 'PATCH',
          body: { status: 'Messaged' },
        }),
        sendRequest(`${baseUrl}/api/contacts/${sampleId}`, {
          method: 'DELETE',
        }),
      ];

      const responses = await Promise.all(checks);
      for (const res of responses) {
        assert.equal(res.status, 401);
        assert.equal(res.json.success, false);
      }
    } finally {
      await closeTestServer(server);
    }
  });

  it('supports full Job CRUD, pagination, canonical URL normalization, and duplicate prevention', async () => {
    const stores = createIsolatedStores();
    const app = createApp({ config: createTestConfig(), ...stores });
    const { server, baseUrl } = await startTestServer(app);

    try {
      const userA = await registerUserSession(baseUrl, {
        name: 'User A',
        email: 'usera@example.com',
      });

      // Create job with slugged URL + tracking query; ignores spoofed userId in body
      const createRes = await sendRequest(`${baseUrl}/api/jobs`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': userA.csrfToken },
        cookies: userA.cookies,
        body: {
          userId: newObjectId(),
          title: 'Full Stack Engineer',
          company: 'Stripe',
          location: 'San Francisco, CA',
          workplaceType: 'Hybrid',
          employmentType: 'Full-time',
          salary: '$180,000',
          canonicalUrl:
            'https://linkedin.com/jobs/view/full-stack-engineer-4012345678/?trk=search',
          savedAt: '2026-12-17T08:00:00.000Z',
        },
      });

      assert.equal(createRes.status, 201);
      assert.equal(createRes.json.success, true);
      const job1 = createRes.json.job;
      assert.equal(job1.title, 'Full Stack Engineer');
      assert.equal(job1.status, 'Saved');
      assert.equal(
        job1.canonicalUrl,
        'https://www.linkedin.com/jobs/view/4012345678/'
      );
      assert.equal(stores.jobStore.jobs[0].userId, userA.user.id);

      // Duplicate canonical URL for same user (different URL variant) -> 409
      const dupRes = await sendRequest(`${baseUrl}/api/jobs`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': userA.csrfToken },
        cookies: userA.cookies,
        body: {
          title: 'Full Stack Engineer',
          company: 'Stripe',
          canonicalUrl:
            'https://www.linkedin.com/jobs/search/?currentJobId=4012345678',
        },
      });
      assert.equal(dupRes.status, 409);

      // Generic search URLs normalize to null so distinct jobs from search are not blocked
      const searchJob1 = await sendRequest(`${baseUrl}/api/jobs`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': userA.csrfToken },
        cookies: userA.cookies,
        body: {
          title: 'Backend Engineer',
          company: 'Alpha',
          canonicalUrl: 'https://www.linkedin.com/jobs/search/?keywords=node',
          savedAt: '2026-12-17T09:00:00.000Z',
        },
      });
      assert.equal(searchJob1.status, 201);
      assert.equal(searchJob1.json.job.canonicalUrl, null);

      const searchJob2 = await sendRequest(`${baseUrl}/api/jobs`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': userA.csrfToken },
        cookies: userA.cookies,
        body: {
          title: 'Platform Engineer',
          company: 'Beta',
          canonicalUrl: 'https://www.linkedin.com/jobs/search/?keywords=node',
          savedAt: '2026-12-17T10:00:00.000Z',
        },
      });
      assert.equal(searchJob2.status, 201);
      assert.equal(searchJob2.json.job.canonicalUrl, null);

      // Pagination check: 3 jobs total, limit=2 -> page 1 has 2, page 2 has 1
      const page1 = await sendRequest(`${baseUrl}/api/jobs?page=1&limit=2`, {
        cookies: userA.cookies,
      });
      assert.equal(page1.status, 200);
      assert.equal(page1.json.jobs.length, 2);
      assert.equal(page1.json.jobs[0].title, 'Platform Engineer');
      assert.deepEqual(page1.json.pagination, {
        page: 1,
        limit: 2,
        total: 3,
        totalPages: 2,
        hasNextPage: true,
        hasPrevPage: false,
      });

      const page2 = await sendRequest(`${baseUrl}/api/jobs?page=2&limit=2`, {
        cookies: userA.cookies,
      });
      assert.equal(page2.status, 200);
      assert.equal(page2.json.jobs.length, 1);
      assert.equal(page2.json.jobs[0].title, 'Full Stack Engineer');
      assert.equal(page2.json.pagination.hasNextPage, false);
      assert.equal(page2.json.pagination.hasPrevPage, true);

      // Retrieve single job
      const getOne = await sendRequest(`${baseUrl}/api/jobs/${job1.id}`, {
        cookies: userA.cookies,
      });
      assert.equal(getOne.status, 200);
      assert.equal(getOne.json.job.id, job1.id);

      // Update job
      const patchRes = await sendRequest(`${baseUrl}/api/jobs/${job1.id}`, {
        method: 'PATCH',
        headers: { 'X-CSRF-Token': userA.csrfToken },
        cookies: userA.cookies,
        body: {
          location: 'Remote',
          salary: '$200,000',
        },
      });
      assert.equal(patchRes.status, 200);
      assert.equal(patchRes.json.job.location, 'Remote');
      assert.equal(patchRes.json.job.salary, '$200,000');

      // Delete job
      const delRes = await sendRequest(`${baseUrl}/api/jobs/${job1.id}`, {
        method: 'DELETE',
        headers: { 'X-CSRF-Token': userA.csrfToken },
        cookies: userA.cookies,
      });
      assert.equal(delRes.status, 200);
      assert.equal(delRes.json.deletedJobId, job1.id);

      const getDeleted = await sendRequest(`${baseUrl}/api/jobs/${job1.id}`, {
        cookies: userA.cookies,
      });
      assert.equal(getDeleted.status, 404);
    } finally {
      await closeTestServer(server);
    }
  });

  it('supports Contact CRUD, URL normalization, duplicate prevention, and cascading delete on job removal', async () => {
    const stores = createIsolatedStores();
    const app = createApp({ config: createTestConfig(), ...stores });
    const { server, baseUrl } = await startTestServer(app);

    try {
      const userA = await registerUserSession(baseUrl, {
        name: 'User A',
        email: 'contacts-a@example.com',
      });

      const job1Res = await sendRequest(`${baseUrl}/api/jobs`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': userA.csrfToken },
        cookies: userA.cookies,
        body: {
          title: 'Backend Engineer',
          company: 'Vercel',
          canonicalUrl: 'https://www.linkedin.com/jobs/view/1111111111/',
        },
      });
      const job2Res = await sendRequest(`${baseUrl}/api/jobs`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': userA.csrfToken },
        cookies: userA.cookies,
        body: {
          title: 'Frontend Engineer',
          company: 'Linear',
          canonicalUrl: 'https://www.linkedin.com/jobs/view/2222222222/',
        },
      });
      const job1Id = job1Res.json.job.id;
      const job2Id = job2Res.json.job.id;

      // Create contact on job1 with tracking params & www.
      const c1Res = await sendRequest(
        `${baseUrl}/api/jobs/${job1Id}/contacts`,
        {
          method: 'POST',
          headers: { 'X-CSRF-Token': userA.csrfToken },
          cookies: userA.cookies,
          body: {
            name: 'Alex Smith',
            role: 'Engineering Manager',
            profileUrl:
              'https://www.linkedin.com/in/Alex-Smith/?trk=public_profile&utm_source=share',
            status: 'Not contacted',
            notes: 'Met at conference.',
          },
        }
      );
      assert.equal(c1Res.status, 201);
      const c1 = c1Res.json.contact;
      assert.equal(c1.profileUrl, 'https://linkedin.com/in/alex-smith');
      assert.equal(c1.status, 'Not contacted');

      // Duplicate normalized LinkedIn URL in same job -> 409
      const dupContactRes = await sendRequest(
        `${baseUrl}/api/jobs/${job1Id}/contacts`,
        {
          method: 'POST',
          headers: { 'X-CSRF-Token': userA.csrfToken },
          cookies: userA.cookies,
          body: {
            name: 'A. Smith',
            profileUrl: 'http://linkedin.com/in/alex-smith///?locale=en_US',
          },
        }
      );
      assert.equal(dupContactRes.status, 409);

      // Same profile URL on a DIFFERENT job is permitted
      const c2Job2Res = await sendRequest(
        `${baseUrl}/api/jobs/${job2Id}/contacts`,
        {
          method: 'POST',
          headers: { 'X-CSRF-Token': userA.csrfToken },
          cookies: userA.cookies,
          body: {
            name: 'Alex Smith',
            profileUrl: 'https://linkedin.com/in/alex-smith',
            status: 'Messaged',
          },
        }
      );
      assert.equal(c2Job2Res.status, 201);

      // List contacts for job1
      const listRes = await sendRequest(
        `${baseUrl}/api/jobs/${job1Id}/contacts`,
        { cookies: userA.cookies }
      );
      assert.equal(listRes.status, 200);
      assert.equal(listRes.json.contacts.length, 1);

      // Update contact status through lifecycle
      for (const nextStatus of ['Messaged', 'Replied', 'Referral received']) {
        const upd = await sendRequest(`${baseUrl}/api/contacts/${c1.id}`, {
          method: 'PATCH',
          headers: { 'X-CSRF-Token': userA.csrfToken },
          cookies: userA.cookies,
          body: { status: nextStatus },
        });
        assert.equal(upd.status, 200);
        assert.equal(upd.json.contact.status, nextStatus);
      }

      // Cascading delete: deleting job1 deletes job1's contact but preserves job2's contact
      const delJob1 = await sendRequest(`${baseUrl}/api/jobs/${job1Id}`, {
        method: 'DELETE',
        headers: { 'X-CSRF-Token': userA.csrfToken },
        cookies: userA.cookies,
      });
      assert.equal(delJob1.status, 200);
      assert.equal(delJob1.json.deletedContactsCount, 1);
      assert.equal(stores.contactStore.contacts.length, 1);
      assert.equal(stores.contactStore.contacts[0].jobId, job2Id);

      // Direct contact deletion on job2
      const delC2 = await sendRequest(
        `${baseUrl}/api/contacts/${c2Job2Res.json.contact.id}`,
        {
          method: 'DELETE',
          headers: { 'X-CSRF-Token': userA.csrfToken },
          cookies: userA.cookies,
        }
      );
      assert.equal(delC2.status, 200);
      assert.equal(stores.contactStore.contacts.length, 0);
    } finally {
      await closeTestServer(server);
    }
  });

  it('rejects invalid IDs and invalid job/contact input payloads', async () => {
    const stores = createIsolatedStores();
    const app = createApp({ config: createTestConfig(), ...stores });
    const { server, baseUrl } = await startTestServer(app);

    try {
      const userA = await registerUserSession(baseUrl, {
        name: 'Validator User',
        email: 'validate@example.com',
      });

      const validJobRes = await sendRequest(`${baseUrl}/api/jobs`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': userA.csrfToken },
        cookies: userA.cookies,
        body: { title: 'SWE', company: 'Figma' },
      });
      const validJobId = validJobRes.json.job.id;

      // Invalid ID formats
      for (const reqPromise of [
        sendRequest(`${baseUrl}/api/jobs/not-an-objectid`, {
          cookies: userA.cookies,
        }),
        sendRequest(`${baseUrl}/api/jobs/12345`, {
          method: 'PATCH',
          headers: { 'X-CSRF-Token': userA.csrfToken },
          cookies: userA.cookies,
          body: { title: 'New' },
        }),
        sendRequest(`${baseUrl}/api/jobs/bad-id/contacts`, {
          cookies: userA.cookies,
        }),
        sendRequest(`${baseUrl}/api/contacts/bad-id`, {
          method: 'DELETE',
          headers: { 'X-CSRF-Token': userA.csrfToken },
          cookies: userA.cookies,
        }),
      ]) {
        const res = await reqPromise;
        assert.equal(res.status, 400);
      }

      // Invalid job payloads & pagination
      const badJobPayload = await sendRequest(`${baseUrl}/api/jobs`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': userA.csrfToken },
        cookies: userA.cookies,
        body: {
          title: '',
          company: '',
          canonicalUrl: 'https://evil.com/jobs/view/123',
          status: 'Applied',
        },
      });
      assert.equal(badJobPayload.status, 400);

      const badPagination = await sendRequest(
        `${baseUrl}/api/jobs?page=0&limit=500`,
        { cookies: userA.cookies }
      );
      assert.equal(badPagination.status, 400);

      // Invalid contact payloads
      const badContactUrl = await sendRequest(
        `${baseUrl}/api/jobs/${validJobId}/contacts`,
        {
          method: 'POST',
          headers: { 'X-CSRF-Token': userA.csrfToken },
          cookies: userA.cookies,
          body: {
            name: 'External Person',
            profileUrl: 'https://google.com/in/someone',
          },
        }
      );
      assert.equal(badContactUrl.status, 400);

      const badContactStatus = await sendRequest(
        `${baseUrl}/api/jobs/${validJobId}/contacts`,
        {
          method: 'POST',
          headers: { 'X-CSRF-Token': userA.csrfToken },
          cookies: userA.cookies,
          body: {
            name: 'Valid Person',
            status: 'Offer Accepted',
          },
        }
      );
      assert.equal(badContactStatus.status, 400);

      // Cannot reassign contact's jobId on PATCH
      const goodContact = await sendRequest(
        `${baseUrl}/api/jobs/${validJobId}/contacts`,
        {
          method: 'POST',
          headers: { 'X-CSRF-Token': userA.csrfToken },
          cookies: userA.cookies,
          body: { name: 'Valid Person' },
        }
      );
      const reassignRes = await sendRequest(
        `${baseUrl}/api/contacts/${goodContact.json.contact.id}`,
        {
          method: 'PATCH',
          headers: { 'X-CSRF-Token': userA.csrfToken },
          cookies: userA.cookies,
          body: { jobId: newObjectId(), status: 'Messaged' },
        }
      );
      assert.equal(reassignRes.status, 400);
    } finally {
      await closeTestServer(server);
    }
  });

  it('prevents cross-user access to jobs and contacts (User A vs User B)', async () => {
    const stores = createIsolatedStores();
    const app = createApp({ config: createTestConfig(), ...stores });
    const { server, baseUrl } = await startTestServer(app);

    try {
      const userA = await registerUserSession(baseUrl, {
        name: 'Alice',
        email: 'alice@example.com',
      });
      const userB = await registerUserSession(baseUrl, {
        name: 'Bob',
        email: 'bob@example.com',
      });

      // User B creates a job and a contact
      const bJobRes = await sendRequest(`${baseUrl}/api/jobs`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': userB.csrfToken },
        cookies: userB.cookies,
        body: {
          title: 'Security Engineer',
          company: 'Cloudflare',
          canonicalUrl: 'https://www.linkedin.com/jobs/view/7777777777/',
        },
      });
      const bJobId = bJobRes.json.job.id;

      const bContactRes = await sendRequest(
        `${baseUrl}/api/jobs/${bJobId}/contacts`,
        {
          method: 'POST',
          headers: { 'X-CSRF-Token': userB.csrfToken },
          cookies: userB.cookies,
          body: {
            name: 'Bob Contact',
            profileUrl: 'https://linkedin.com/in/bob-contact',
          },
        }
      );
      const bContactId = bContactRes.json.contact.id;

      // User A can independently save the same canonical LinkedIn job URL for herself
      const aSameUrlRes = await sendRequest(`${baseUrl}/api/jobs`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': userA.csrfToken },
        cookies: userA.cookies,
        body: {
          title: 'Security Engineer',
          company: 'Cloudflare',
          canonicalUrl: 'https://www.linkedin.com/jobs/view/7777777777/',
        },
      });
      assert.equal(aSameUrlRes.status, 201);

      // User A cannot view, update, or delete User B's job
      assert.equal(
        (
          await sendRequest(`${baseUrl}/api/jobs/${bJobId}`, {
            cookies: userA.cookies,
          })
        ).status,
        404
      );
      assert.equal(
        (
          await sendRequest(`${baseUrl}/api/jobs/${bJobId}`, {
            method: 'PATCH',
            headers: { 'X-CSRF-Token': userA.csrfToken },
            cookies: userA.cookies,
            body: { title: 'Hijacked' },
          })
        ).status,
        404
      );
      assert.equal(
        (
          await sendRequest(`${baseUrl}/api/jobs/${bJobId}`, {
            method: 'DELETE',
            headers: { 'X-CSRF-Token': userA.csrfToken },
            cookies: userA.cookies,
          })
        ).status,
        404
      );

      // User A cannot list or create contacts on User B's job
      assert.equal(
        (
          await sendRequest(`${baseUrl}/api/jobs/${bJobId}/contacts`, {
            cookies: userA.cookies,
          })
        ).status,
        404
      );
      assert.equal(
        (
          await sendRequest(`${baseUrl}/api/jobs/${bJobId}/contacts`, {
            method: 'POST',
            headers: { 'X-CSRF-Token': userA.csrfToken },
            cookies: userA.cookies,
            body: { name: 'Injected Contact' },
          })
        ).status,
        404
      );

      // User A cannot update or delete User B's contact
      assert.equal(
        (
          await sendRequest(`${baseUrl}/api/contacts/${bContactId}`, {
            method: 'PATCH',
            headers: { 'X-CSRF-Token': userA.csrfToken },
            cookies: userA.cookies,
            body: { status: 'Referral received' },
          })
        ).status,
        404
      );
      assert.equal(
        (
          await sendRequest(`${baseUrl}/api/contacts/${bContactId}`, {
            method: 'DELETE',
            headers: { 'X-CSRF-Token': userA.csrfToken },
            cookies: userA.cookies,
          })
        ).status,
        404
      );

      // Verify User B's job and contact remain intact
      const bList = await sendRequest(
        `${baseUrl}/api/jobs/${bJobId}/contacts`,
        { cookies: userB.cookies }
      );
      assert.equal(bList.status, 200);
      assert.equal(bList.json.contacts.length, 1);
      assert.equal(bList.json.contacts[0].name, 'Bob Contact');
    } finally {
      await closeTestServer(server);
    }
  });
});
