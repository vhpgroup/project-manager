-- CreateEnum
CREATE TYPE "CustomerReturnType" AS ENUM ('RETURN', 'RECALL');

-- CreateTable
CREATE TABLE "delivery_plans" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "tenderId" TEXT NOT NULL,
    "planNumber" TEXT NOT NULL,
    "name" TEXT,
    "plannedDate" TIMESTAMP(3),
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_orders" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "tenderId" TEXT NOT NULL,
    "deliveryPlanId" TEXT,
    "deliveryNumber" TEXT NOT NULL,
    "deliveryDate" TIMESTAMP(3) NOT NULL,
    "deliveryAddress" TEXT,
    "receiverName" TEXT,
    "vehicleInfo" TEXT,
    "status" "DocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "confirmedById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "cancellationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_items" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "deliveryOrderId" TEXT NOT NULL,
    "tenderItemId" TEXT NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "notes" TEXT,

    CONSTRAINT "delivery_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_returns" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "tenderId" TEXT NOT NULL,
    "returnType" "CustomerReturnType" NOT NULL DEFAULT 'RETURN',
    "returnNumber" TEXT NOT NULL,
    "returnDate" TIMESTAMP(3) NOT NULL,
    "reason" TEXT,
    "status" "DocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "confirmedAt" TIMESTAMP(3),
    "confirmedById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "cancellationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customer_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_return_items" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "customerReturnId" TEXT NOT NULL,
    "tenderItemId" TEXT NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "notes" TEXT,

    CONSTRAINT "customer_return_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acceptance_records" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "tenderId" TEXT NOT NULL,
    "acceptanceNumber" TEXT NOT NULL,
    "acceptanceDate" TIMESTAMP(3) NOT NULL,
    "description" TEXT,
    "participants" TEXT,
    "status" "DocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "confirmedAt" TIMESTAMP(3),
    "confirmedById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "cancellationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acceptance_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acceptance_items" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "acceptanceRecordId" TEXT NOT NULL,
    "tenderItemId" TEXT NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "unitPriceExcludingTax" DECIMAL(18,2) NOT NULL,
    "taxRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "notes" TEXT,

    CONSTRAINT "acceptance_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acceptance_adjustments" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "acceptanceRecordId" TEXT NOT NULL,
    "tenderItemId" TEXT NOT NULL,
    "adjustmentNumber" TEXT NOT NULL,
    "adjustmentDate" TIMESTAMP(3) NOT NULL,
    "quantityDelta" DECIMAL(18,3) NOT NULL,
    "reason" TEXT,
    "status" "DocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "confirmedAt" TIMESTAMP(3),
    "confirmedById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "cancellationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acceptance_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "delivery_plans_organizationId_tenderId_idx" ON "delivery_plans"("organizationId", "tenderId");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_plans_organizationId_planNumber_key" ON "delivery_plans"("organizationId", "planNumber");

-- CreateIndex
CREATE INDEX "delivery_orders_organizationId_tenderId_idx" ON "delivery_orders"("organizationId", "tenderId");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_orders_organizationId_deliveryNumber_key" ON "delivery_orders"("organizationId", "deliveryNumber");

-- CreateIndex
CREATE INDEX "delivery_items_deliveryOrderId_idx" ON "delivery_items"("deliveryOrderId");

-- CreateIndex
CREATE INDEX "delivery_items_tenderItemId_idx" ON "delivery_items"("tenderItemId");

-- CreateIndex
CREATE INDEX "customer_returns_organizationId_tenderId_idx" ON "customer_returns"("organizationId", "tenderId");

-- CreateIndex
CREATE UNIQUE INDEX "customer_returns_organizationId_returnNumber_key" ON "customer_returns"("organizationId", "returnNumber");

-- CreateIndex
CREATE INDEX "customer_return_items_customerReturnId_idx" ON "customer_return_items"("customerReturnId");

-- CreateIndex
CREATE INDEX "customer_return_items_tenderItemId_idx" ON "customer_return_items"("tenderItemId");

-- CreateIndex
CREATE INDEX "acceptance_records_organizationId_tenderId_idx" ON "acceptance_records"("organizationId", "tenderId");

-- CreateIndex
CREATE UNIQUE INDEX "acceptance_records_organizationId_acceptanceNumber_key" ON "acceptance_records"("organizationId", "acceptanceNumber");

-- CreateIndex
CREATE INDEX "acceptance_items_acceptanceRecordId_idx" ON "acceptance_items"("acceptanceRecordId");

-- CreateIndex
CREATE INDEX "acceptance_items_tenderItemId_idx" ON "acceptance_items"("tenderItemId");

-- CreateIndex
CREATE INDEX "acceptance_adjustments_acceptanceRecordId_idx" ON "acceptance_adjustments"("acceptanceRecordId");

-- CreateIndex
CREATE INDEX "acceptance_adjustments_tenderItemId_idx" ON "acceptance_adjustments"("tenderItemId");

-- CreateIndex
CREATE UNIQUE INDEX "acceptance_adjustments_organizationId_adjustmentNumber_key" ON "acceptance_adjustments"("organizationId", "adjustmentNumber");

-- AddForeignKey
ALTER TABLE "delivery_plans" ADD CONSTRAINT "delivery_plans_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "tenders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_orders" ADD CONSTRAINT "delivery_orders_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "tenders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_orders" ADD CONSTRAINT "delivery_orders_deliveryPlanId_fkey" FOREIGN KEY ("deliveryPlanId") REFERENCES "delivery_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_items" ADD CONSTRAINT "delivery_items_deliveryOrderId_fkey" FOREIGN KEY ("deliveryOrderId") REFERENCES "delivery_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_items" ADD CONSTRAINT "delivery_items_tenderItemId_fkey" FOREIGN KEY ("tenderItemId") REFERENCES "tender_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_returns" ADD CONSTRAINT "customer_returns_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "tenders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_return_items" ADD CONSTRAINT "customer_return_items_customerReturnId_fkey" FOREIGN KEY ("customerReturnId") REFERENCES "customer_returns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_return_items" ADD CONSTRAINT "customer_return_items_tenderItemId_fkey" FOREIGN KEY ("tenderItemId") REFERENCES "tender_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acceptance_records" ADD CONSTRAINT "acceptance_records_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "tenders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acceptance_items" ADD CONSTRAINT "acceptance_items_acceptanceRecordId_fkey" FOREIGN KEY ("acceptanceRecordId") REFERENCES "acceptance_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acceptance_items" ADD CONSTRAINT "acceptance_items_tenderItemId_fkey" FOREIGN KEY ("tenderItemId") REFERENCES "tender_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acceptance_adjustments" ADD CONSTRAINT "acceptance_adjustments_acceptanceRecordId_fkey" FOREIGN KEY ("acceptanceRecordId") REFERENCES "acceptance_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acceptance_adjustments" ADD CONSTRAINT "acceptance_adjustments_tenderItemId_fkey" FOREIGN KEY ("tenderItemId") REFERENCES "tender_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
