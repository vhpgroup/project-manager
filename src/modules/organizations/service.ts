import { prisma } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import type { AuthContext } from "@/modules/permissions/service";

export interface OrganizationInfo {
  id: string;
  code: string;
  name: string;
  taxCode: string | null;
  address: string | null;
}

/** The current user's organization (always scoped from the session). */
export async function getCurrentOrganization(
  ctx: AuthContext,
): Promise<OrganizationInfo> {
  const org = await prisma.organization.findUnique({
    where: { id: ctx.organizationId },
    select: { id: true, code: true, name: true, taxCode: true, address: true },
  });
  if (!org) throw new NotFoundError("Tổ chức", ctx.organizationId);
  return org;
}
