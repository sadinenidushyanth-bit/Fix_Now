class Booking {
  constructor({ id, customerId, providerId, serviceType, address, scheduledAt, status = 'requested', createdAt = new Date() } = {}) {
    this.id = id;
    this.customerId = customerId;
    this.providerId = providerId;
    this.serviceType = serviceType;
    this.address = address;
    this.scheduledAt = scheduledAt;
    this.status = status;
    this.createdAt = createdAt;
  }

  toJSON() {
    return {
      id: this.id,
      customerId: this.customerId,
      providerId: this.providerId,
      serviceType: this.serviceType,
      address: this.address,
      scheduledAt: this.scheduledAt,
      status: this.status,
      createdAt: this.createdAt
    };
  }
}

module.exports = Booking;
