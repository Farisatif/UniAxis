import { createReportsGenerateHandler } from "@/lib/api/reports";

/**
 * /api/reports/generate?type=… — توليد تقرير من خدمة التقارير
 * المعتمدة (PR #89) بنطاق الدور والقسم، أو تصديره
 * format=csv|xlsx بمنحة reports:export (مهمة «التقارير»،
 * 1 يناير 2027).
 */
export const GET = createReportsGenerateHandler();
