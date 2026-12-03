import { createRepositories } from '../src/infrastructure/repositories/repositoryFactory.js';
import { createManagedIdentity } from '../src/application/usecases/identityUseCases.js';
import { USER_ROLE } from '../src/domain/roles.js';

const repositories = createRepositories();

try {
  const administrator = await createManagedIdentity(repositories.identityRepository, {
    name: process.env.ADMIN_NAME,
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  }, USER_ROLE.ADMIN);
  console.log(JSON.stringify({ id: administrator.id, email: administrator.email, role: administrator.role }));
} finally {
  repositories.close();
}
