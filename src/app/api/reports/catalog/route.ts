import { createReportsCatalogHandler } from "@/lib/api/reports";

/**
 * /api/reports/catalog — كتالوج التقارير المسموحة لدور المنفّذ
 * وخيارات معاييرها داخل نطاقه (مهمة «التقارير»، 1 يناير 2027).
 * منحة reports:view، وكل دور يرى تقاريره فقط.
 */
export const GET = createReportsCatalogHandler();
