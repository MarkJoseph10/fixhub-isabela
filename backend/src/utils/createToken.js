import jwt from "jsonwebtoken";

export function createToken(userId, role, jwtSecret, tokenVersion = 0) {
  return jwt.sign({ userId, role, tv: Number(tokenVersion || 0) }, jwtSecret, { expiresIn: "7d" });
}

