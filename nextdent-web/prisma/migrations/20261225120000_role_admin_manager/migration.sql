-- AlterEnum: two more roles. Nobody's role changes.
ALTER TYPE "Role" ADD VALUE 'ADMIN' AFTER 'OWNER';
ALTER TYPE "Role" ADD VALUE 'MANAGER' AFTER 'ADMIN';
