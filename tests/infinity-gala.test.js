"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const createQueue = require("../systems/galaInvite");

const plannerPath = path.join(__dirname, "../images/infinity-gala-planner.webp");
const quietLogger = { warn() {} };
const firstId = "100000000000000001";
const secondId = "100000000000000002";
const recordId = id => `infinity-gala-2026:${id}`;

function database() {
  const records = new Map();
  let inserts = 0;
  let updateFailure = false;
  const collection = {
    async insertOne(record, options) {
      inserts++;
      assert.deepEqual(options, { writeConcern: { w: "majority" } });
      await Promise.resolve();
      if (records.has(record._id)) {
        throw Object.assign(new Error("Duplicate key"), { code: 11000 });
      }
      records.set(record._id, { ...record });
      return { acknowledged: true, insertedId: record._id };
    },
    async updateOne(filter, update) {
      if (updateFailure) throw new Error("Status write unavailable");
      Object.assign(records.get(filter._id), update.$set);
    }
  };
  const db = {
    collection(name) {
      assert.equal(name, "galaInvites");
      return collection;
    }
  };
  return {
    records,
    collection,
    connect: async () => db,
    get inserts() { return inserts; },
    failUpdates() { updateFailure = true; }
  };
}

function makeQueue(store, options = {}) {
  return createQueue(store.connect, {
    plannerPath, spacingMs: 0, logger: quietLogger, enabled: true, ...options
  });
}

function player(id = firstId, send) {
  const calls = [];
  return {
    id, bot: false, calls,
    async send(payload) {
      calls.push(payload);
      return send ? send(payload) : { id: "200000000000000001" };
    }
  };
}

test("first use sends the exact server link and local planner, with claim persisted first", async () => {
  const store = database();
  const user = player(firstId, async payload => {
    assert.equal(store.records.get(recordId(firstId)).status, "claimed");
    assert.match(payload.embeds[0].title, /GrootX Infinity Gala/);
    assert.match(payload.embeds[0].description, /https:\/\/discord.gg\/brSXHJaHcp/);
    assert.equal(payload.components[0].components[0].url, "https://discord.gg/brSXHJaHcp");
    assert.equal(payload.embeds[0].image.url, "attachment://" + payload.files[0].name);
    assert.deepEqual(payload.files[0].attachment, fs.readFileSync(plannerPath));
    assert.deepEqual(payload.allowedMentions, { parse: [] });
    return { id: "200000000000000009" };
  });
  assert.equal(await makeQueue(store)(user), true);
  const record = store.records.get(recordId(firstId));
  assert.equal(record.status, "sent");
  assert.equal(record.messageId, "200000000000000009");
});

test("repeated commands use the in-memory result without more claims", async () => {
  const store = database();
  const user = player();
  const queue = makeQueue(store);
  await queue(user);
  assert.equal(await queue(user), false);
  assert.equal(await queue(user), false);
  assert.equal(user.calls.length, 1);
  assert.equal(store.inserts, 1);
});

test("simultaneous commands and interactions queue only one invitation", async () => {
  const store = database();
  const user = player();
  const queue = makeQueue(store);
  await Promise.all(Array.from({ length: 40 }, () => queue(user)));
  assert.equal(user.calls.length, 1);
  assert.equal(store.inserts, 1);
});

test("two bot processes sharing a ledger cannot both deliver to one user", async () => {
  const store = database();
  const user = player();
  await Promise.all([makeQueue(store)(user), makeQueue(store)(user)]);
  assert.equal(user.calls.length, 1);
  assert.equal(store.records.size, 1);
});

test("a new process does not resend a delivered invitation", async () => {
  const store = database();
  const user = player();
  await makeQueue(store)(user);
  assert.equal(await makeQueue(store)(user), false);
  assert.equal(user.calls.length, 1);
});

test("closed DMs are recorded and never retried, including after restart", async () => {
  const store = database();
  const user = player(firstId, async () => {
    throw Object.assign(new Error("Cannot send messages"), { code: 50007 });
  });
  const queue = makeQueue(store);
  assert.equal(await queue(user), false);
  await queue(user);
  await makeQueue(store)(user);
  assert.equal(user.calls.length, 1);
  assert.equal(store.records.get(recordId(firstId)).status, "failed");
  assert.equal(store.records.get(recordId(firstId)).errorCode, "50007");
});

test("a failed status write after delivery never permits another DM", async () => {
  const store = database();
  store.failUpdates();
  const user = player();
  assert.equal(await makeQueue(store)(user), true);
  assert.equal(store.records.get(recordId(firstId)).status, "claimed");
  assert.equal(await makeQueue(store)(user), false);
  assert.equal(user.calls.length, 1);
});

test("a claim left by a crashed process is never retried", async () => {
  const store = database();
  store.records.set(recordId(firstId), { _id: recordId(firstId), status: "claimed" });
  const user = player();
  assert.equal(await makeQueue(store)(user), false);
  assert.equal(user.calls.length, 0);
});

test("database failure sends nothing and a later use can claim successfully", async () => {
  const store = database();
  let connectionFails = true;
  const queue = createQueue(async () => {
    if (connectionFails) throw new Error("Database unavailable");
    return store.connect();
  }, { plannerPath, spacingMs: 0, logger: quietLogger, enabled: true });
  const user = player();
  assert.equal(await queue(user), false);
  assert.equal(user.calls.length, 0);
  connectionFails = false;
  assert.equal(await queue(user), true);
  assert.equal(user.calls.length, 1);
});

test("a nonduplicate insert error prevents sending", async () => {
  const store = database();
  store.collection.insertOne = async () => { throw new Error("Write unavailable"); };
  const user = player();
  assert.equal(await makeQueue(store)(user), false);
  assert.equal(user.calls.length, 0);
});

test("an unacknowledged claim cannot send a DM", async () => {
  const store = database();
  store.collection.insertOne = async () => ({ acknowledged: false });
  const user = player();
  assert.equal(await makeQueue(store)(user), false);
  assert.equal(user.calls.length, 0);
});

test("a failed DM does not stop the next player's invitation", async () => {
  const store = database();
  const queue = makeQueue(store);
  const first = player(firstId, async () => { throw new Error("DM unavailable"); });
  const second = player(secondId);
  assert.deepEqual(await Promise.all([queue(first), queue(second)]), [false, true]);
  assert.equal(second.calls.length, 1);
  assert.equal(store.records.get(recordId(secondId)).status, "sent");
});

test("bots and invalid inputs never create records", async () => {
  const store = database();
  const queue = makeQueue(store);
  const bot = { ...player(), bot: true };
  assert.equal(await queue(bot), false);
  assert.equal(await queue(null), false);
  assert.equal(await queue(player("invalid")), false);
  assert.equal(await queue({ id: firstId, bot: false }), false);
  assert.equal(store.inserts, 0);
});

test("missing planner and disabled campaign leave commands and records alone", async () => {
  const store = database();
  const user = player();
  assert.equal(await makeQueue(store, { plannerPath: path.join(__dirname, "missing.webp") })(user), false);
  assert.equal(await makeQueue(store, { enabled: false })(user), false);
  assert.equal(user.calls.length, 0);
  assert.equal(store.inserts, 0);
});
