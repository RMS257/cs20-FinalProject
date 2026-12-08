const { MongoClient } = require('mongodb');

async function openMongoWorkouts(uri, dbName) {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    try {
        await client.connect();
        const sets = client.db(dbName).collection('workout_sets');
        await sets.createIndex({ owner: 1, createdAt: -1, _id: -1 });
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
            close: () => client.close()
        };
    } catch (error) {
        await client.close();
        throw error;
    }
}

module.exports = { openMongoWorkouts };
