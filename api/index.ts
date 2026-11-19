// Vercel picks every file in /api up as a serverless function.
// The real implementation lives in backend/src/serverless.ts so the backend
// tsconfig and tests cover it; this file only re-exports the handler.
export { default } from '../backend/src/serverless';
