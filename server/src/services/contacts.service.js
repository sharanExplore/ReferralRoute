import { Contact, toSafeContact } from '../models/Contact.js';
import { getDatabaseStatus } from '../config/db.js';
import { createHttpError } from '../utils/httpError.js';
import { createMongooseJobStore } from './jobs.service.js';

/**
 * Default Mongoose-backed persistence store for referral contacts.
 */
export function createMongooseContactStore() {
  function assertDbConnected() {
    if (!getDatabaseStatus().connected) {
      throw createHttpError(503, 'Database service is currently unavailable.');
    }
  }

  return {
    async listContactsForJob(userId, jobId) {
      assertDbConnected();
      return Contact.find({ userId, jobId }).sort({ createdAt: -1 }).exec();
    },

    async findContactByIdForUser(userId, contactId) {
      assertDbConnected();
      return Contact.findOne({ _id: contactId, userId }).exec();
    },

    async findContactByProfileUrl(
      userId,
      jobId,
      profileUrl,
      excludeContactId = null
    ) {
      assertDbConnected();
      if (!profileUrl) return null;
      const filter = { userId, jobId, profileUrl };
      if (excludeContactId) {
        filter._id = { $ne: excludeContactId };
      }
      return Contact.findOne(filter).exec();
    },

    async createContact(contactData) {
      assertDbConnected();
      try {
        return await Contact.create(contactData);
      } catch (err) {
        if (err?.code === 11000) {
          throw createHttpError(
            409,
            'A contact with this LinkedIn profile URL is already tracked for this job.'
          );
        }
        throw err;
      }
    },

    async updateContactForUser(userId, contactId, updates) {
      assertDbConnected();
      try {
        return await Contact.findOneAndUpdate(
          { _id: contactId, userId },
          { $set: updates },
          { new: true, runValidators: true }
        ).exec();
      } catch (err) {
        if (err?.code === 11000) {
          throw createHttpError(
            409,
            'A contact with this LinkedIn profile URL is already tracked for this job.'
          );
        }
        throw err;
      }
    },

    async deleteContactForUser(userId, contactId) {
      assertDbConnected();
      return Contact.findOneAndDelete({ _id: contactId, userId }).exec();
    },
  };
}

/**
 * Creates the referral contact service enforcing job & contact ownership and deduplication.
 */
export function createContactsService({
  contactStore = createMongooseContactStore(),
  jobStore = createMongooseJobStore(),
} = {}) {
  async function assertJobOwnedByUser(userId, jobId) {
    const job = await jobStore.findJobByIdForUser(userId, jobId);
    if (!job) {
      throw createHttpError(404, 'Job not found.');
    }
    return job;
  }

  return {
    async listContactsForJob(userId, jobId) {
      await assertJobOwnedByUser(userId, jobId);
      const contacts = await contactStore.listContactsForJob(userId, jobId);
      return contacts.map(toSafeContact);
    },

    async createContact(userId, jobId, data) {
      await assertJobOwnedByUser(userId, jobId);

      if (data.profileUrl) {
        const duplicate = await contactStore.findContactByProfileUrl(
          userId,
          jobId,
          data.profileUrl
        );
        if (duplicate) {
          throw createHttpError(
            409,
            'A contact with this LinkedIn profile URL is already tracked for this job.'
          );
        }
      }

      const created = await contactStore.createContact({
        ...data,
        userId,
        jobId,
      });
      return toSafeContact(created);
    },

    async updateContact(userId, contactId, updates) {
      const existing = await contactStore.findContactByIdForUser(
        userId,
        contactId
      );
      if (!existing) {
        throw createHttpError(404, 'Contact not found.');
      }

      if (updates.profileUrl) {
        const duplicate = await contactStore.findContactByProfileUrl(
          userId,
          String(existing.jobId),
          updates.profileUrl,
          contactId
        );
        if (duplicate) {
          throw createHttpError(
            409,
            'A contact with this LinkedIn profile URL is already tracked for this job.'
          );
        }
      }

      const updated = await contactStore.updateContactForUser(
        userId,
        contactId,
        updates
      );
      if (!updated) {
        throw createHttpError(404, 'Contact not found.');
      }
      return toSafeContact(updated);
    },

    async deleteContact(userId, contactId) {
      const deleted = await contactStore.deleteContactForUser(
        userId,
        contactId
      );
      if (!deleted) {
        throw createHttpError(404, 'Contact not found.');
      }
      return {
        deletedContactId: String(deleted._id || deleted.id),
      };
    },
  };
}
