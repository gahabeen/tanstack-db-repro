import { createCollection, createLiveQueryCollection } from "@tanstack/db";
import { QueryClient } from "@tanstack/query-core";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { sleep } from "bun";
import z from "zod";

// -- utils

const randomRange = (min: number, max: number) =>
  Math.floor(Math.random() * (max - min + 1)) + min;

const simulateAsyncDelay = (min: number, max: number) =>
  new Promise((resolve) => setTimeout(resolve, randomRange(min, max)));

// -- collections

const queryClient = new QueryClient();

const userCollection = createCollection(
  queryCollectionOptions({
    queryClient,
    id: "users",
    schema: z.object({
      id: z.number(),
      name: z.string(),
    }),
    queryKey: ["users"],
    syncMode: "on-demand",
    getKey: (item) => item.id,
    queryFn: async (ctx) => {
      const limit = ctx.meta?.loadSubsetOptions.limit ?? 10;
      await simulateAsyncDelay(500, 700);
      console.log("[queryFn] actually fetched users from server");
      return [
        { id: 1, name: "Alice" },
        { id: 2, name: "Bob" },
      ].slice(0, limit);
    },
    onInsert: async ({ transaction, collection }) => {
      const inserts = transaction.mutations.map((m) => m.modified);
      await simulateAsyncDelay(300, 500);
      collection.utils.writeInsert(inserts);
      return { refetch: false };
    },
    onUpdate: async ({ transaction, collection }) => {
      const updates = transaction.mutations.map((m) => ({
        ...m.changes,
        id: m.key,
      }));
      await simulateAsyncDelay(300, 500);
      collection.utils.writeUpsert(updates);
      return { refetch: false };
    },
    onDelete: async ({ transaction, collection }) => {
      const deletes = transaction.mutations.map((m) => m.key);
      await simulateAsyncDelay(300, 500);
      collection.utils.writeDelete(deletes);
      return { refetch: false };
    },
  }),
);

const users = createLiveQueryCollection((q) => {
  return q.from({ user: userCollection });
});

await users.preload();

const stateA = await users.stateWhenReady();
console.log("[Reading state A after waiting]", stateA.size);

await sleep(2000);

const stateB = await users.stateWhenReady();
console.log("[Reading state B after waiting]", stateB.size);

// This would ideally output:
// - [queryFn] actually fetched users from server
// - [Reading state A after waiting] 2
// - [Reading state B after waiting] 2

// But it outputs:
// - [Reading state A after waiting] 0
// - [queryFn] actually fetched users from server
// - [Reading state B after waiting] 2

// --- Now with a limit
console.log("\n--- Now with a limit\n");

const users2 = createLiveQueryCollection((q) => {
  return q
    .from({ user: userCollection })
    .orderBy(({ user }) => user.id)
    .limit(100);
});

await users2.preload();

const state2A = await users2.stateWhenReady();
console.log("[Reading state 2A after waiting]", state2A.size);

await sleep(2000);

const state2B = await users2.stateWhenReady();
console.log("[Reading state 2B after waiting]", state2B.size);

// This would ideally output:
// - [queryFn] actually fetched users from server
// - [Reading state 2A after waiting] 2
// - [Reading state 2B after waiting] 2

// But it outputs:
// - [queryFn] actually fetched users from server
// - [queryFn] actually fetched users from server
// - [Reading state 2A after waiting] 2
// - [Reading state 2B after waiting] 2