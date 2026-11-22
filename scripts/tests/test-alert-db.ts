import { database } from "../../services/alert-service/src/config/database.js";

async function main() {
  try {
    const result = await database.query(
      "SELECT current_database() AS database, current_user AS username"
    );

    console.log("Alert Service database connection successful:");
    console.log(result.rows[0]);
  } catch (error) {
    console.error("Database connection failed:", error);
    process.exitCode = 1;
  } finally {
    await database.end();
  }
}

main();
