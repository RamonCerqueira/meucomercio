module.exports = {
  apps: [
    {
      name: "meucomercio-api",
      script: "dist/main.js",
      env: { NODE_ENV: "production", SECURE_COOKIE: "true" },
    },
    {
      name: "meucomercio-web",
      script: "node_modules/next/dist/bin/next",
      args: "start -H 127.0.0.1 -p 4311",
      env: { NODE_ENV: "production" },
    },
  ],
};
