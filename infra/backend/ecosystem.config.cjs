module.exports = {
  apps: [
    {
      name: "uniaxis-backend",
      script: "node_modules/next/dist/bin/next",
      args: "start -H 127.0.0.1 -p 3000",
      cwd: "/var/www/uniaxis",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_restarts: 10,
      restart_delay: 3000,
      max_memory_restart: "512M",
      env_production: {
        NODE_ENV: "production",
        PORT: "3000",
        HOSTNAME: "127.0.0.1",
      },
      out_file: "/var/log/uniaxis/backend-out.log",
      error_file: "/var/log/uniaxis/backend-error.log",
      merge_logs: true,
      time: true,
    },
  ],
};
