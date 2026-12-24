import mongoose from 'mongoose';

let mongod;

/**
 * Uses TEST_MONGODB_URI when provided (fast, and works offline — point it at
 * any local mongod). Otherwise spins up mongodb-memory-server, which downloads
 * a MongoDB binary on first use.
 */
export async function startDb() {
  const uri = process.env.TEST_MONGODB_URI;
  if (uri) {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  } else {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
  }
  // Make sure unique indexes exist before the first test relies on them.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}

export async function stopDb() {
  if (!mongod && process.env.TEST_MONGODB_URI) {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
}

export async function clearDb() {
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
}
