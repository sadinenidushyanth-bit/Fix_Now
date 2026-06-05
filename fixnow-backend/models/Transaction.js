class Transaction {
  constructor({ id, bookingId, userId, providerId, amount, currency = 'INR', paymentId, status = 'pending', createdAt = new Date() } = {}) {
    this.id = id;
    this.bookingId = bookingId;
    this.userId = userId;
    this.providerId = providerId;
    this.amount = amount;
    this.currency = currency;
    this.paymentId = paymentId;
    this.status = status;
    this.createdAt = createdAt;
  }

  toJSON() {
    return {
      id: this.id,
      bookingId: this.bookingId,
      userId: this.userId,
      providerId: this.providerId,
      amount: this.amount,
      currency: this.currency,
      paymentId: this.paymentId,
      status: this.status,
      createdAt: this.createdAt
    };
  }
}

module.exports = Transaction;
