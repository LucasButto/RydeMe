import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'api/**/*.test.ts'],
    environment: 'node',
    setupFiles: [],
  },
});
