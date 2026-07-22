-- CreateEnum
CREATE TYPE "CostAllocationMethod" AS ENUM ('MANUAL', 'BY_VALUE', 'BY_QUANTITY');

-- CreateTable
CREATE TABLE "cost_categories" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cost_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "direct_costs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "tenderId" TEXT NOT NULL,
    "costCategoryId" TEXT NOT NULL,
    "costNumber" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "costDate" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "vatAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "vatDeductible" BOOLEAN NOT NULL DEFAULT true,
    "supplierId" TEXT,
    "allocationMethod" "CostAllocationMethod" NOT NULL DEFAULT 'BY_VALUE',
    "tenderLotId" TEXT,
    "tenderItemId" TEXT,
    "deliveryOrderId" TEXT,
    "status" "DocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "confirmedById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "cancellationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "direct_costs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cost_allocations" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "directCostId" TEXT NOT NULL,
    "tenderItemId" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "cost_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cost_categories_organizationId_code_key" ON "cost_categories"("organizationId", "code");

-- CreateIndex
CREATE INDEX "direct_costs_organizationId_tenderId_idx" ON "direct_costs"("organizationId", "tenderId");

-- CreateIndex
CREATE UNIQUE INDEX "direct_costs_organizationId_costNumber_key" ON "direct_costs"("organizationId", "costNumber");

-- CreateIndex
CREATE INDEX "cost_allocations_tenderItemId_idx" ON "cost_allocations"("tenderItemId");

-- CreateIndex
CREATE UNIQUE INDEX "cost_allocations_directCostId_tenderItemId_key" ON "cost_allocations"("directCostId", "tenderItemId");

-- AddForeignKey
ALTER TABLE "direct_costs" ADD CONSTRAINT "direct_costs_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "tenders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "direct_costs" ADD CONSTRAINT "direct_costs_costCategoryId_fkey" FOREIGN KEY ("costCategoryId") REFERENCES "cost_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "direct_costs" ADD CONSTRAINT "direct_costs_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "direct_costs" ADD CONSTRAINT "direct_costs_tenderLotId_fkey" FOREIGN KEY ("tenderLotId") REFERENCES "tender_lots"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "direct_costs" ADD CONSTRAINT "direct_costs_tenderItemId_fkey" FOREIGN KEY ("tenderItemId") REFERENCES "tender_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "direct_costs" ADD CONSTRAINT "direct_costs_deliveryOrderId_fkey" FOREIGN KEY ("deliveryOrderId") REFERENCES "delivery_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_allocations" ADD CONSTRAINT "cost_allocations_directCostId_fkey" FOREIGN KEY ("directCostId") REFERENCES "direct_costs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_allocations" ADD CONSTRAINT "cost_allocations_tenderItemId_fkey" FOREIGN KEY ("tenderItemId") REFERENCES "tender_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
