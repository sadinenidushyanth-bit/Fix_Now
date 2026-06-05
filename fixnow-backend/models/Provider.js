class Provider {
  constructor({ uid, name, serviceType, phone, rating = 0, status = 'pending', createdAt = new Date() } = {}) {
    this.uid = uid;
    this.name = name;
    this.serviceType = serviceType;
    this.phone = phone;
    this.rating = rating;
    this.status = status;
    this.createdAt = createdAt;
  }

  toJSON() {
    return {
      uid: this.uid,
      name: this.name,
      serviceType: this.serviceType,
      phone: this.phone,
      rating: this.rating,
      status: this.status,
      createdAt: this.createdAt
    };
  }
}

module.exports = Provider;
