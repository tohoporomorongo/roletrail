import assert from "node:assert/strict";
import test from "node:test";

test(
  "unreachable Redis bypasses cache without failing PostgreSQL reads",
  {
    skip: process.env.TEST_POSTGRES !== "1",
  },
  async (t) => {
    process.env.REDIS_URL = "redis://127.0.0.1:1";

    const { getVacancy } = await import("../src/vacancies/cache.js");
    const { closeRedis } = await import("../src/redis.js");

    t.after(closeRedis);

    const { pool } = await import("../src/database.js");
    const { rows } = await pool.query(
      "SELECT id FROM vacancies ORDER BY id LIMIT 1",
    );

    assert.ok(rows[0]);

    for (let index = 0; index < 2; index++) {
      const { job, status } = await getVacancy(rows[0].id);

      assert.equal(status, "BYPASS");
      assert.equal(job?.id, rows[0].id);
    }
  },
);
