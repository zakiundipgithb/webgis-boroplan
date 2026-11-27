const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

class JwtBcryptAuthService {
  constructor({ jwtSecret, expiresIn = '8h', saltRounds = 10 }) {
    this.jwtSecret = jwtSecret;
    this.expiresIn = expiresIn;
    this.saltRounds = saltRounds;
  }

  async hashPassword(plainPassword) {
    return bcrypt.hash(plainPassword, this.saltRounds);
  }

  async verifyPassword(inputPassword, { passwordHash, plainPassword } = {}) {
    if (passwordHash) {
      return bcrypt.compare(inputPassword, passwordHash);
    }
    if (plainPassword && /^\$2[aby]\$/.test(plainPassword)) {
      return bcrypt.compare(inputPassword, plainPassword);
    }
    return inputPassword === plainPassword;
  }

  signToken(payload) {
    return jwt.sign(payload, this.jwtSecret, { expiresIn: this.expiresIn });
  }

  verifyToken(token) {
    return new Promise((resolve, reject) => {
      jwt.verify(token, this.jwtSecret, (err, decoded) => {
        if (err) return reject(err);
        resolve(decoded);
      });
    });
  }
}

module.exports = JwtBcryptAuthService;
