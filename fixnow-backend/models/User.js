class User {
  constructor({ uid, email, name, phone, role = 'customer', createdAt = new Date() } = {}) {
    this.uid = uid;
    this.email = email;
    this.name = name;
    this.phone = phone;
    this.role = role;
    this.createdAt = createdAt;
  }

  toJSON() {
    return {
      uid: this.uid,
      email: this.email,
      name: this.name,
      phone: this.phone,
      role: this.role,
      createdAt: this.createdAt
    };
  }
}

module.exports = User;
