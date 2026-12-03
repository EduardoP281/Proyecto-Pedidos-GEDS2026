export class CategoryRepository {
  async list() {
    throw new Error('CategoryRepository.list() not implemented');
  }

  async getById() {
    throw new Error('CategoryRepository.getById() not implemented');
  }

  async create() {
    throw new Error('CategoryRepository.create() not implemented');
  }

  async update() {
    throw new Error('CategoryRepository.update() not implemented');
  }

  async remove() {
    throw new Error('CategoryRepository.remove() not implemented');
  }
}

export class ProductRepository {
  async list() {
    throw new Error('ProductRepository.list() not implemented');
  }

  async getById() {
    throw new Error('ProductRepository.getById() not implemented');
  }

  async create() {
    throw new Error('ProductRepository.create() not implemented');
  }

  async update() {
    throw new Error('ProductRepository.update() not implemented');
  }

  async remove() {
    throw new Error('ProductRepository.remove() not implemented');
  }
}

export class OrderRepository {
  async list() {
    throw new Error('OrderRepository.list() not implemented');
  }

  async getById() {
    throw new Error('OrderRepository.getById() not implemented');
  }

  async create() {
    throw new Error('OrderRepository.create() not implemented');
  }

  async updateStatus(_id, _expectedStatus, _nextStatus) {
    throw new Error('OrderRepository.updateStatus() not implemented');
  }
}
