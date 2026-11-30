// JWT signing secret. Set JWT_SECRET in server/.env; the fallback is for local development only
// (it is public in the original repository, so never rely on it in production).
module.exports = {
  secret: process.env.JWT_SECRET || "the-a-team-is-perfect",
};
