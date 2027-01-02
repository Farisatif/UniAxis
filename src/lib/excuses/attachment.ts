/**
 * مرفقات الأعذار — تحقق نوع/حجم وتخزين في Supabase Storage.
 *
 * مصدر القائمة: SRS ‏FR-045 يشترط الإرفاق «ضمن أنواع الملفات
 * وأحجامها المسموح بها» دون تحديد قائمة؛ فالقائمة هنا هي الحد
 * الأدنى المتفق عليه (PDF وصور شائعة، 10MB كحد أقصى) إلى أن
 * يحدد المدير غير ذلك.
 */
import { validationError } from "@/lib/errors/app-error";

/** حاوية تخزين مرفقات الأعذار في Supabase Storage (تُنشأ حيًا قبل الاستخدام). */
export const EXCUSE_ATTACHMENTS_BUCKET = "excuse-attachments";

/** أكبر حجم مرفق مسموح: 10 ميغابايت. */
export const EXCUSE_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

/** أنواع الملفات المسموحة للمستند المؤيد. */
export const EXCUSE_ATTACHMENT_ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;

export interface AttachmentMeta {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

/** مدة صلاحية رابط عرض المراجع للمرفق المخزّن (ثوانٍ). */
export const EXCUSE_ATTACHMENT_URL_TTL_SECONDS = 3600;

/** يرفض المرفق بنوع غير مسموح أو حجم يتجاوز الحد، قبل أي تخزين. */
export function validateAttachment(meta: AttachmentMeta): void {
  if (!meta.fileName?.trim()) {
    throw validationError(
      [{ field: "attachment", code: "required", message: "اسم ملف المرفق مطلوب" }],
      "بيانات المرفق ناقصة",
    );
  }
  if (!(EXCUSE_ATTACHMENT_ALLOWED_TYPES as readonly string[]).includes(meta.mimeType)) {
    throw validationError(
      [
        {
          field: "attachment",
          code: "unsupported_type",
          message: `نوع الملف غير مسموح (${meta.mimeType})؛ المسموح: PDF وJPG وPNG`,
        },
      ],
      "نوع ملف المرفق غير مسموح",
    );
  }
  if (!Number.isFinite(meta.sizeBytes) || meta.sizeBytes <= 0) {
    throw validationError(
      [{ field: "attachment", code: "invalid_size", message: "حجم المرفق غير صالح" }],
      "بيانات المرفق ناقصة",
    );
  }
  if (meta.sizeBytes > EXCUSE_ATTACHMENT_MAX_BYTES) {
    throw validationError(
      [
        {
          field: "attachment",
          code: "too_large",
          message: `حجم المرفق يتجاوز الحد المسموح (10MB)`,
        },
      ],
      "حجم ملف المرفق يتجاوز الحد المسموح",
    );
  }
}
