class Part {
  constructor({ id, name, description, price, approved = false, createdAt = new Date() } = {}) {
    this.id = id;
    this.name = name;
    this.description = description;
    this.price = price;
    this.approved = approved;
    this.createdAt = createdAt;
  }

  toJSON() {
    return {
      id: this.id,
      name: this.name,
      description: this.description,
      price: this.price,
      approved: this.approved,
      createdAt: this.createdAt
    };
  }
}

module.exports = Part;
