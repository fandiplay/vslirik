module.exports = {
  apps: [{
    name: 'aitakatta-preview',
    cwd: __dirname,
    script: 'server.cjs',
    env: { PORT: '8790' },
    autorestart: true,
    max_memory_restart: '600M',
  }],
};
