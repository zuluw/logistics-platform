-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "delivery_date" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "orders_delivery_date_idx" ON "orders"("delivery_date");
