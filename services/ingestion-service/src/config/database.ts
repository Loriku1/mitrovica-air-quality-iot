import pg from "pg";
import dotenv from "dotenv";

dotenv.config();

const { Pool } = pg;

export const database = new Pool({
  connectionString: process.env.INGESTION_DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

database.on("error", (error) => {
  console.error("Unexpected PostgreSQL error:", error);
});
