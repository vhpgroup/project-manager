/**
 * Central permission & role catalog.
 *
 * This file is the single source of truth for permission codes and default
 * system roles. It is synced into the database (Permission / Role /
 * RolePermission tables) by `syncRolesAndPermissions` and used by seeds and
 * tests, so code and data can never drift apart.
 */

export const PERMISSION_CODES = [
  // administration
  "org.manage",
  "user.manage",
  "audit.read",
  // partners
  "customer.read",
  "customer.write",
  "supplier.read",
  "supplier.write",
  // tenders & contracts
  "tender.read",
  "tender.write",
  "tender.confirm",
  // purchasing
  "purchasing.read",
  "purchasing.write",
  "purchasing.confirm",
  // inventory (goods receipt, supplier return, serials, adjustments)
  "inventory.read",
  "inventory.write",
  "inventory.confirm",
  // deliveries
  "delivery.read",
  "delivery.write",
  "delivery.confirm",
  // acceptances
  "acceptance.read",
  "acceptance.write",
  "acceptance.confirm",
  // invoicing
  "invoice.read",
  "invoice.write",
  "invoice.confirm",
  // payments (receipts, supplier payments, advances, retentions)
  "payment.read",
  "payment.write",
  "payment.confirm",
  // direct costs
  "cost.read",
  "cost.write",
  // sensitive financial aggregates: cost price, payables, profit, cash flow
  "finance.read",
  // reporting
  "report.read",
  "report.finance",
  // documents
  "document.read",
  "document.write",
] as const;

export type PermissionCode = (typeof PERMISSION_CODES)[number];

export const PERMISSION_DESCRIPTIONS: Record<PermissionCode, string> = {
  "org.manage": "Quản lý thông tin tổ chức",
  "user.manage": "Quản lý tài khoản và phân quyền",
  "audit.read": "Xem nhật ký thay đổi (audit log)",
  "customer.read": "Xem khách hàng",
  "customer.write": "Tạo/sửa khách hàng",
  "supplier.read": "Xem nhà cung cấp",
  "supplier.write": "Tạo/sửa nhà cung cấp",
  "tender.read": "Xem gói thầu, hợp đồng",
  "tender.write": "Tạo/sửa gói thầu, hợp đồng, phụ lục",
  "tender.confirm": "Xác nhận gói thầu, hợp đồng, phụ lục",
  "purchasing.read": "Xem kế hoạch mua, đơn mua, giá mua",
  "purchasing.write": "Tạo/sửa kế hoạch mua, đơn mua",
  "purchasing.confirm": "Xác nhận đơn mua",
  "inventory.read": "Xem nhận hàng, tồn giữ cho gói, serial",
  "inventory.write": "Nhận hàng, trả nhà cung cấp, điều chỉnh",
  "inventory.confirm": "Xác nhận phiếu nhận/trả/điều chỉnh",
  "delivery.read": "Xem kế hoạch giao, phiếu giao",
  "delivery.write": "Tạo/sửa phiếu giao, thu hồi, trả lại",
  "delivery.confirm": "Xác nhận phiếu giao",
  "acceptance.read": "Xem biên bản nghiệm thu",
  "acceptance.write": "Tạo/sửa biên bản nghiệm thu",
  "acceptance.confirm": "Xác nhận nghiệm thu",
  "invoice.read": "Xem hóa đơn đầu ra/đầu vào",
  "invoice.write": "Tạo/sửa hóa đơn",
  "invoice.confirm": "Xác nhận hóa đơn",
  "payment.read": "Xem phiếu thu, phiếu chi, tạm ứng, giữ lại",
  "payment.write": "Tạo/sửa phiếu thu, phiếu chi, phân bổ",
  "payment.confirm": "Xác nhận phiếu thu, phiếu chi",
  "cost.read": "Xem chi phí trực tiếp",
  "cost.write": "Tạo/sửa chi phí và phân bổ chi phí",
  "finance.read":
    "Xem dữ liệu tài chính nhạy cảm: giá vốn, công nợ, lợi nhuận, dòng tiền",
  "report.read": "Xem báo cáo vận hành",
  "report.finance": "Xem và xuất báo cáo tài chính quản trị",
  "document.read": "Xem/tải chứng từ",
  "document.write": "Tải lên và liên kết chứng từ",
};

export const ROLE_CODES = [
  "ADMIN",
  "DIRECTOR",
  "PROJECT_MANAGER",
  "PURCHASING",
  "WAREHOUSE_DELIVERY",
  "ACCOUNTANT",
  "VIEWER",
] as const;

export type RoleCode = (typeof ROLE_CODES)[number];

interface RoleDefinition {
  name: string;
  description: string;
  permissions: readonly PermissionCode[] | "ALL";
}

export const ROLE_DEFINITIONS: Record<RoleCode, RoleDefinition> = {
  ADMIN: {
    name: "Quản trị hệ thống",
    description: "Toàn quyền: quản lý tài khoản, phân quyền, xem audit log",
    permissions: "ALL",
  },
  DIRECTOR: {
    name: "Ban giám đốc",
    description:
      "Xem toàn bộ dự án, giá vốn, chi phí, công nợ, lợi nhuận; xác nhận nghiệp vụ",
    permissions: [
      "audit.read",
      "customer.read",
      "supplier.read",
      "tender.read",
      "tender.confirm",
      "purchasing.read",
      "purchasing.confirm",
      "inventory.read",
      "inventory.confirm",
      "delivery.read",
      "delivery.confirm",
      "acceptance.read",
      "acceptance.confirm",
      "invoice.read",
      "invoice.confirm",
      "payment.read",
      "payment.confirm",
      "cost.read",
      "finance.read",
      "report.read",
      "report.finance",
      "document.read",
    ],
  },
  PROJECT_MANAGER: {
    name: "Quản lý dự án",
    description:
      "Quản lý gói thầu, tiến độ, giao hàng, nghiệm thu và chứng từ dự án",
    permissions: [
      "customer.read",
      "customer.write",
      "supplier.read",
      "tender.read",
      "tender.write",
      "tender.confirm",
      "inventory.read",
      "delivery.read",
      "delivery.write",
      "delivery.confirm",
      "acceptance.read",
      "acceptance.write",
      "acceptance.confirm",
      "invoice.read",
      "report.read",
      "document.read",
      "document.write",
    ],
  },
  PURCHASING: {
    name: "Mua hàng",
    description:
      "Quản lý nhà cung cấp, kế hoạch mua, đơn mua, giá mua và theo dõi nhận hàng",
    permissions: [
      "supplier.read",
      "supplier.write",
      "tender.read",
      "purchasing.read",
      "purchasing.write",
      "purchasing.confirm",
      "inventory.read",
      "delivery.read",
      "report.read",
      "document.read",
      "document.write",
    ],
  },
  WAREHOUSE_DELIVERY: {
    name: "Kho và giao hàng",
    description: "Nhận hàng, quản lý serial, giao hàng, trả hàng, điều chỉnh",
    permissions: [
      "customer.read",
      "supplier.read",
      "tender.read",
      "inventory.read",
      "inventory.write",
      "inventory.confirm",
      "delivery.read",
      "delivery.write",
      "delivery.confirm",
      "acceptance.read",
      "report.read",
      "document.read",
      "document.write",
    ],
  },
  ACCOUNTANT: {
    name: "Kế toán",
    description:
      "Hóa đơn, thu chi, phải thu, phải trả, chi phí, báo cáo tài chính quản trị",
    permissions: [
      "customer.read",
      "supplier.read",
      "tender.read",
      "purchasing.read",
      "inventory.read",
      "delivery.read",
      "acceptance.read",
      "invoice.read",
      "invoice.write",
      "invoice.confirm",
      "payment.read",
      "payment.write",
      "payment.confirm",
      "cost.read",
      "cost.write",
      "finance.read",
      "report.read",
      "report.finance",
      "document.read",
      "document.write",
    ],
  },
  VIEWER: {
    name: "Chỉ xem",
    description: "Chỉ xem dữ liệu vận hành được cấp, không thấy dữ liệu tài chính",
    permissions: [
      "customer.read",
      "supplier.read",
      "tender.read",
      "inventory.read",
      "delivery.read",
      "acceptance.read",
      "report.read",
      "document.read",
    ],
  },
};

/** Resolve the concrete permission list for a role definition. */
export function permissionsForRole(code: RoleCode): readonly PermissionCode[] {
  const def = ROLE_DEFINITIONS[code];
  return def.permissions === "ALL" ? PERMISSION_CODES : def.permissions;
}
