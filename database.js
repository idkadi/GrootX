"use strict";
const { MongoClient } = require("mongodb");

let db;
let client;
let connecting;

async function connectDB() {
  if (db) return db;
  if (!connecting) {
    connecting = (async () => {
      const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
      if (!uri) throw new Error("Set MONGO_URI in the bot's .env file before starting GrootX.");
      const nextClient = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 });
      try {
        await nextClient.connect();
        const nextDB = nextClient.db(process.env.MONGO_DB_NAME || "grootx");
        if (!nextDB.client?.startSession) {
          Object.defineProperty(nextDB, "client", { value: nextClient, configurable: true });
        }
        client = nextClient;
        db = nextDB;
        console.log("✅ MongoDB connected");
        return db;
      } catch (error) {
        await nextClient.close().catch(() => {});
        throw error;
      }
    })().finally(() => { connecting = null; });
  }
  return connecting;
}

connectDB.close = async function close() {
  if (connecting) await connecting.catch(() => {});
  const previous = client;
  client = null;
  db = null;
  if (previous) await previous.close();
};

module.exports = connectDB;
