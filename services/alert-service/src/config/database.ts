import pg from "pg";
import dotenv from "dotenv";

dotenv.config();

const { Pool } = pg;

if (!process.env.ALERT_DATABASE_URL) {
  throw new Error("ALERT_DATABASE_URL is not configured");
}

export const database = new Pool({
  connectionString: process.env.ALERT_DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

database.on("error", (error) => {
  console.error("Unexpected Alert PostgreSQL error:", error);
});
