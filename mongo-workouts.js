const { createHash } = require('node:crypto');
const { MongoClient } = require('mongodb');

async function openMongoWorkouts(uri, dbName) {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    try {
        await client.connect();
        const db = client.db(dbName);
        const sets = db.collection('workout_sets');
        const workouts = db.collection('workout_sessions');
        const plans = db.collection('workout_plans');
        const accounts = db.collection('members');
        const sessions = db.collection('member_sessions');
        const order = { owner: 1, createdAt: -1, _id: -1 };
        const visible = { _id: 0, owner: 0 };
        await Promise.all([
            sets.createIndex(order), workouts.createIndex(order),
            accounts.createIndex({ username: 1 }, { unique: true }),
            sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
        ]);
        return {
            members: {
                async addMember(username, salt, passwordHash) {
                    try {
                        const result = await accounts.insertOne({ username, salt, passwordHash });
                        return { id: String(result.insertedId), username };
                    } catch (error) {
                        if (error.code === 11000) return null;
                        throw error;
                    }
                },
                async findMember(username) {
                    const found = await accounts.findOne({ username });
                    if (!found) return null;
                    return { id: String(found._id), username, salt: found.salt, passwordHash: found.passwordHash };
                },
                async saveSession(tokenHash, memberId, username, expiresAt) {
                    await sessions.insertOne({ _id: tokenHash, memberId, username, expiresAt });
                },
                async findSession(tokenHash, now) {
                    return sessions.findOne({ _id: tokenHash, expiresAt: { $gt: now } },
                        { projection: { _id: 0, memberId: 1, username: 1 } });
                },
                async deleteSession(tokenHash) {
                    await sessions.deleteOne({ _id: tokenHash });
                }
            },
            plans: {
                async load(memberId) {
                    const record = await plans.findOne({ _id: memberId }, { projection: { _id: 0, plan: 1 } });
                    return record?.plan ?? null;
                },
                async save(memberId, plan) {
                    await plans.updateOne({ _id: memberId }, { $set: { plan, updatedAt: new Date() } }, { upsert: true });
                }
            },
            async list(owner) {
                return sets.find({ owner }, { projection: { _id: 0, owner: 0 } })
                    .sort({ createdAt: -1, _id: -1 }).limit(20).toArray();
            },
            async save(owner, set) {
                const entry = { ...set, createdAt: new Date() };
                await sets.insertOne({ owner, ...entry });
                return entry;
            },
            async listSessions(owner) {
                return workouts.find({ owner }, { projection: visible })
                    .sort({ createdAt: -1, _id: -1 }).limit(20).toArray();
            },
            async saveSession(owner, workout) {
                const key = createHash('sha256').update(owner + ':' + workout.requestId).digest('hex');
                return workouts.findOneAndUpdate(
                    { _id: key, owner },
                    { $setOnInsert: { ...workout, createdAt: new Date() } },
                    { upsert: true, returnDocument: 'after', projection: visible }
                );
            },
            close: () => client.close()
        };
    } catch (error) {
        await client.close();
        throw error;
    }
}

module.exports = { openMongoWorkouts };
