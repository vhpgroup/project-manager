import { InvalidStateError } from "@/lib/errors";

/**
 * Tender lifecycle state machine.
 *
 *   ACTIVE ──► COMPLETED     (đóng gói thầu khi hoàn tất)
 *   ACTIVE ──► CANCELLED     (chỉ khi không còn hợp đồng CONFIRMED — kiểm ở service)
 *   COMPLETED ──► ACTIVE     (mở lại để bổ sung chứng từ muộn)
 *   CANCELLED ──► (terminal) (không quay lại; audit trail phải phản ánh sự thật)
 *
 * CANCELLED là trạng thái cuối: một gói thầu đã hủy mà "sống lại" sẽ làm sai
 * lệch mọi báo cáo tài chính đã chốt. Nếu hủy nhầm, tạo gói thầu mới và
 * import lại dữ liệu.
 */
export type TenderStatus = "ACTIVE" | "COMPLETED" | "CANCELLED";

const ALLOWED_TRANSITIONS: Record<TenderStatus, readonly TenderStatus[]> = {
  ACTIVE: ["COMPLETED", "CANCELLED"],
  COMPLETED: ["ACTIVE"],
  CANCELLED: [],
};

const STATUS_LABELS: Record<TenderStatus, string> = {
  ACTIVE: "Đang thực hiện",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã hủy",
};

export function isTenderStatusTransitionAllowed(
  from: TenderStatus,
  to: TenderStatus,
): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/** Throws `InvalidStateError` when `from → to` is not a legal transition. */
export function assertTenderStatusTransition(
  from: TenderStatus,
  to: TenderStatus,
): void {
  if (from === to) return;
  if (isTenderStatusTransitionAllowed(from, to)) return;
  if (from === "CANCELLED") {
    throw new InvalidStateError(
      "Gói thầu đã hủy là trạng thái cuối, không thể kích hoạt lại. " +
        "Nếu hủy nhầm, hãy tạo gói thầu mới.",
    );
  }
  throw new InvalidStateError(
    `Không thể chuyển gói thầu từ "${STATUS_LABELS[from]}" sang "${STATUS_LABELS[to]}".`,
  );
}
