import { isCouponCloudStorageConfigured } from "@/lib/couponStorage";
import { listAllCouponShops } from "@/lib/couponShopStorage";
import CouponsAdminClient from "./CouponsAdminClient";

export const dynamic = "force-dynamic";

export default async function AdminCouponsPage() {
  const initialShops = await listAllCouponShops({ bypassCache: true }).catch(() => []);
  const sortedShops = [...initialShops].sort(
    (a, b) => (b.commissionRate || 0) - (a.commissionRate || 0)
  );

  return (
    <CouponsAdminClient
      initialShops={sortedShops}
      cloudStorageConfigured={isCouponCloudStorageConfigured()}
    />
  );
}
