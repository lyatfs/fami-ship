import 'dotenv/config';

export const config = {
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT || 3300),
  databaseUrl: process.env.DATABASE_URL || 'postgres://fami:fami@localhost:5433/fami_ship',
  testDatabaseUrl: process.env.TEST_DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET || 'change-me',
  jwtTtl: process.env.JWT_TTL || '8h',
};
