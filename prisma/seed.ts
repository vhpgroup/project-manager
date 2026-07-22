/**
 * Seed script: syncs the role/permission catalog and creates a demo
 * organization with one demo account per role.
 *
 * Demo password for ALL accounts: Demo@2026
 * (documented in README — change immediately for any real deployment)
 */
import { PrismaClient } from "../src/generated/prisma";
import { syncRolesAndPermissions } from "../src/modules/permissions/sync";
import { ROLE_CODES } from "../src/modules/permissions/catalog";
import { hashPassword } from "../src/modules/auth/password";

const prisma = new PrismaClient();

const DEMO_PASSWORD = "Demo@2026";

const DEMO_USERS: { email: string; fullName: string; role: (typeof ROLE_CODES)[number] }[] =
  [
    { email: "admin@demo.local", fullName: "Quản trị hệ thống", role: "ADMIN" },
    { email: "director@demo.local", fullName: "Giám đốc", role: "DIRECTOR" },
    {
      email: "pm@demo.local",
      fullName: "Quản lý dự án",
      role: "PROJECT_MANAGER",
    },
    { email: "purchasing@demo.local", fullName: "Mua hàng", role: "PURCHASING" },
    {
      email: "warehouse@demo.local",
      fullName: "Kho & Giao hàng",
      role: "WAREHOUSE_DELIVERY",
    },
    { email: "accountant@demo.local", fullName: "Kế toán", role: "ACCOUNTANT" },
    { email: "viewer@demo.local", fullName: "Nhân viên xem", role: "VIEWER" },
  ];

async function main() {
  console.log("Syncing roles & permissions...");
  await syncRolesAndPermissions(prisma);

  console.log("Creating demo organization...");
  const org = await prisma.organization.upsert({
    where: { code: "DEMO" },
    create: {
      code: "DEMO",
      name: "Công ty TNHH Thương mại Demo",
      taxCode: "0100000000",
      address: "Hà Nội, Việt Nam",
    },
    update: {},
  });

  const passwordHash = hashPassword(DEMO_PASSWORD);

  for (const demoUser of DEMO_USERS) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { code: demoUser.role },
    });
    const user = await prisma.user.upsert({
      where: { email: demoUser.email },
      create: {
        organizationId: org.id,
        email: demoUser.email,
        fullName: demoUser.fullName,
        passwordHash,
      },
      update: {},
    });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      create: { userId: user.id, roleId: role.id },
      update: {},
    });
    console.log(`  ${demoUser.email} (${demoUser.role})`);
  }

  console.log("\nSeed completed.");
  console.log(`Demo accounts use password: ${DEMO_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
