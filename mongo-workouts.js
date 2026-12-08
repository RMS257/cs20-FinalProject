const { createHash } = require('node:crypto');
const { MongoClient } = require('mongodb');

async function openMongoWorkouts(uri, dbName) {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    try {
        await client.connect();
        const db = client.db(dbName);
        const sets = db.collection('workout_sets');
        const workouts = db.collection('workout_sessions');
        const order = { owner: 1, createdAt: -1, _id: -1 };
        const visible = { _id: 0, owner: 0 };
        await Promise.all([sets.createIndex(order), workouts.createIndex(order)]);
        return {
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
