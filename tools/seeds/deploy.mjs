import { seedPlatform } from "./run.mjs";

// Only the test pipeline invokes this job; production never seeds business data.
if (
  process.env.DEPLOY_ENV !== "test" ||
  process.env.SEED_ALLOW_INTERNAL !== "true" ||
  !["administration", "inventory", "purchases"].includes(process.env.SEED_SCOPE)
) {
  console.error(
    "El seed de despliegue requiere DEPLOY_ENV=test y autorización explícita.",
  );
  process.exitCode = 1;
} else {
  seedPlatform({
    environment: "testing",
    scope: process.env.SEED_SCOPE,
    skipBootstrap: true, // auth-init has already created the first administrator.
    adminEmail: process.env.SEED_ADMIN_EMAIL,
    adminPassword: process.env.SEED_ADMIN_PASSWORD,
    serviceOrigins: {
      auth: "http://auth:3001",
      inventory: "http://inventory:8081",
      purchases: "http://purchases:8000",
    },
  })
    .then((counts) => console.log(JSON.stringify(counts)))
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
