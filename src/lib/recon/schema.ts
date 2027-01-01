export const ORDERS_REQUIRED = [
  'Order ID',
  'Product Name',
  'SKU Reference No.',
  'Deal Price',
  'Quantity',
  'Order Status',
] as const;

export const INCOME_REQUIRED = [
  'View By',
  'Order ID',
  'Product Name',
  'Total Released Amount (S$)',
  'Product Price',
  'Refund Amount',
  'Rebate Provided by Shopee',
  'Voucher Sponsored by Seller',
  'Coin Cashback Sponsored by Seller',
  'Shipping Fee Paid by Buyer',
  'Shipping Fee Charged by Logistic Provider',
  'Shipping Rebate From Shopee',
  'Reverse Shipping Fee',
  'Shipping Fee Saver Program Savings',
  'Return to Seller Fee',
  'Commission fee (Incl. GST)',
  'Transaction Fee (Incl. Gst)',
  'Lost Compensation',
] as const;

export const SYNTHETIC_SKUS = ['RF', 'LC', 'TF', 'CF', 'SF', 'VR', 'SC', 'AJ', 'BD'] as const;
export type SyntheticSku = (typeof SYNTHETIC_SKUS)[number];

export type OrderRow = {
  orderId: string;
  productName: string;
  sku: string;
  dealPrice: number;
  quantity: number;
  totalOrderAmount: number;
  returnedQuantity?: number;
};

export type IncomeRow = {
  orderId: string;
  productName: string;
  productPrice: number;
  bcrsDeposit: number;
  refundAmount: number;
  totalReleased: number;
  totalShippingFee: number;
  commissionFee: number;
  transactionFee: number;
  vouchersAndRebates: number;
  lostCompensation: number;
  serviceFee: number;
  orderedAt?: unknown;
};

export const MONEY_FIELDS = [
  'productPrice', 'bcrsDeposit', 'refundAmount', 'totalReleased', 'totalShippingFee',
  'commissionFee', 'transactionFee', 'vouchersAndRebates', 'lostCompensation', 'serviceFee',
] as const satisfies readonly (keyof IncomeRow)[];

export type MergedRow = IncomeRow &
  Partial<Pick<OrderRow, 'sku' | 'quantity' | 'totalOrderAmount'>>;

// A trimmed view of an income row that matched no order, surfaced to the UI so
// the user can see exactly which income lines are unmatched.
export type UnmatchedRow = {
  orderId: string;
  productName: string;
  totalReleased: number;
};

export type CompiledRow = {
  sku: string;
  orderId: string;
  productName: string;
  quantity: number | null;
  totalOrderAmount: number;
};

export type PivotRow = {
  sku: string;
  totalQuantity: number;
  totalOrderAmount: number;
};

export type SummaryRow = {
  // Product sales before refunds and fees; equals the Product Breakdown total.
  totalOrderAmount: number;
  // Sum of every Income Compiled row; should equal actualReleased.
  attributedReleased: number;
  totalReleased: number;
  commissionFee: number;
  transactionFee: number;
  totalShippingFee: number;
  vouchersAndRebates: number;
  serviceFee: number;
  adjustments: number;
  actualReleased: number;
  totalExpenses: number;
};

export type ProductBreakdownRow = {
  sku: string;
  totalQuantity: number;
  revenuePerUnit: number;
  totalOrderAmount: number;
  totalFees: number;
  netRevenue: number;
};

export type IncomeSummaryTab = {
  totalRevenue: number;
  shippingSubtotal: number;
  amsCommission: number;
  commission: number;
  serviceFee: number;
  saverProgramFee: number;
  transactionFee: number;
  productGst: number;
  shippingGst: number;
  adsEscrow: number;
  totalExpenses: number;
  totalReleased: number;
};

export type AdjustmentData = {
  total: number;
  items: { orderId: string; amount: number }[];
  // Sheets in the income file that nothing reads, in case one holds money.
  unknownSheets?: string[];
};

export type Reconciliation = {
  actualReleased: number;
  attributedReleased: number;
  releasedGap: number;
  actualFees: number;
  adjustments: number;
  // Anything that doesn't add up, in plain words.
  problems: string[];
  payoutMonths: string[];
  missingOrderMonths: string[];
  // Anything a person should look at: a problem above or an unmatched payout.
  needsReview: boolean;
};
