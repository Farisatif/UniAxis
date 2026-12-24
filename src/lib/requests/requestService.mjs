// UniAxis — خدمة تقديم الطلبات (مهمة «تقديم الطلبات»، 19 ديسمبر 2026)
// مكانها المقصود في المستودع: src/lib/requests/requestService.mjs
//
// النطاق (نص المهمة الحي): أنواع الطلبات المعتمدة كبيانات مرجعية، استقبال
// الطلب ومرفقاته والتحقق منها، توليد رقم متابعة فريد، حالة ابتدائية
// «قيد الدراسة»، عرض طلبات المستخدم مع عزل كامل، وسحب الطلب قبل البت مع
// تسجيل السحب وسببه. خارج النطاق: البت بالقبول/الرفض، الأعذار والاعتراضات
// (خدمتان مستقلتان)، شاشات الواجهة، والرسوم.
//
// الأنواع الثلاثة أدناه هي المذكورة صراحة في نص المهمة (إفادة، إعادة قيد،
// تأجيل)؛ لا تُضاف أنواع أخرى إلا باعتمادها في المتطلبات. الحقول والمرفقات
// موثقة لكل نوع، وجهة المعالجة: قسم الطالب أو إدارة مركزية.
//
// التخزين عبر واجهة store قابلة للحقن (الافتراضي ذاكرة للاختبار/التطوير؛
// في الإنتاج تُربط بجداول Supabase — انظر ملف التسليم). المرفقات تُحفظ
// كبيانات وصفية + مفتاح تخزين (storageKey) بعد رفع البايتات لطبقة التخزين؛
// الخدمة تتحقق من النوع والحجم والعدد قبل الحفظ.

import crypto from "node:crypto";

export const REQUEST_STATUS = {
  UNDER_REVIEW: "under_review", // قيد الدراسة (الحالة الابتدائية بنص المهمة)
  APPROVED: "approved",
  REJECTED: "rejected",
  WITHDRAWN: "withdrawn",
};

export const REQUEST_STATUS_LABELS = {
  under_review: "قيد الدراسة",
  approved: "مقبول",
  rejected: "مرفوض",
  withdrawn: "مسحوب",
};

const MB = 1024 * 1024;
const DOC_MIME = ["application/pdf", "image/png", "image/jpeg"];

export const REQUEST_TYPES = {
  certificate: {
    code: "certificate",
    name: "طلب إفادة",
    description: "إفادة رسمية بحالة الطالب أو الدكتور من القسم.",
    processingBody: "department", // قسم الطالب
    requiredFields: ["purpose"],
    optionalFields: ["notes"],
    attachments: { required: false, maxCount: 3, maxSizeBytes: 5 * MB, allowedMimeTypes: DOC_MIME },
  },
  re_enrollment: {
    code: "re_enrollment",
    name: "طلب إعادة قيد",
    description: "إعادة قيد طالب منقطع أو مفصول وفق لوائح الجامعة.",
    processingBody: "central", // إدارة مركزية
    requiredFields: ["reason", "academicYear"],
    optionalFields: ["notes"],
    attachments: { required: true, maxCount: 5, maxSizeBytes: 5 * MB, allowedMimeTypes: DOC_MIME },
  },
  deferral: {
    code: "deferral",
    name: "طلب تأجيل",
    description: "تأجيل فصل دراسي أو مقرر لسبب موثق.",
    processingBody: "department",
    requiredFields: ["reason", "semester"],
    optionalFields: ["notes"],
    attachments: { required: true, maxCount: 5, maxSizeBytes: 5 * MB, allowedMimeTypes: DOC_MIME },
  },
};

export class RequestServiceError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function fail(code, message) {
  throw new RequestServiceError(code, message);
}

/** مخزن ذاكرة افتراضي — نفس واجهة مخزن Supabase المقصود. */
export function createMemoryRequestStore() {
  const byId = new Map();
  return {
    async insert(request) {
      byId.set(request.id, structuredClone(request));
      return structuredClone(request);
    },
    async update(request) {
      byId.set(request.id, structuredClone(request));
      return structuredClone(request);
    },
    async getById(id) {
      const found = byId.get(id);
      return found ? structuredClone(found) : null;
    },
    async listByRequester(requesterId) {
      return [...byId.values()]
        .filter((r) => r.requesterId === requesterId)
        .map((r) => structuredClone(r));
    },
    async trackingNumberExists(trackingNumber) {
      return [...byId.values()].some((r) => r.trackingNumber === trackingNumber);
    },
  };
}

export function createRequestService({
  store = createMemoryRequestStore(),
  now = () => new Date(),
  idGen = () => crypto.randomUUID(),
  randomSuffix = () => crypto.randomBytes(4).toString("hex").toUpperCase(),
} = {}) {
  async function generateTrackingNumber() {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const candidate = `UA-${now().getUTCFullYear()}-${randomSuffix()}`;
      if (!(await store.trackingNumberExists(candidate))) return candidate;
    }
    fail("TRACKING_NUMBER_FAILED", "تعذّر توليد رقم متابعة فريد، حاول مرة أخرى.");
  }

  function validateAttachments(type, attachments) {
    const rules = type.attachments;
    const list = attachments ?? [];
    if (!Array.isArray(list)) fail("INVALID_ATTACHMENTS", "المرفقات يجب أن تكون قائمة.");
    if (rules.required && list.length === 0) {
      fail("ATTACHMENT_REQUIRED", `طلب «${type.name}» يتطلب مرفقاً واحداً على الأقل.`);
    }
    if (list.length > rules.maxCount) {
      fail("TOO_MANY_ATTACHMENTS", `الحد الأقصى للمرفقات ${rules.maxCount}.`);
    }
    for (const file of list) {
      if (
        !file?.name ||
        !file?.mimeType ||
        typeof file?.sizeBytes !== "number" ||
        !file?.storageKey
      ) {
        fail("INVALID_ATTACHMENT", "بيانات المرفق ناقصة (الاسم/النوع/الحجم/مفتاح التخزين).");
      }
      if (!rules.allowedMimeTypes.includes(file.mimeType)) {
        fail("ATTACHMENT_TYPE_NOT_ALLOWED", `نوع المرفق «${file.name}» غير مسموح.`);
      }
      if (file.sizeBytes <= 0 || file.sizeBytes > rules.maxSizeBytes) {
        fail("ATTACHMENT_TOO_LARGE", `حجم المرفق «${file.name}» يتجاوز الحد المسموح.`);
      }
    }
    return list.map((file) => ({
      id: idGen(),
      name: file.name,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      storageKey: file.storageKey ?? null,
    }));
  }

  return {
    /** أنواع الطلبات المعتمدة بحقولها وقواعد مرفقاتها وجهة معالجتها. */
    listRequestTypes() {
      return Object.values(REQUEST_TYPES).map((type) => structuredClone(type));
    },

    /** تقديم طلب: تحقق كامل قبل الحفظ، رقم متابعة فريد، حالة «قيد الدراسة». */
    async submitRequest({
      requesterId,
      requesterDepartmentId = null,
      typeCode,
      fields = {},
      attachments = [],
    }) {
      if (!requesterId) fail("REQUESTER_REQUIRED", "مقدّم الطلب مطلوب.");
      const type = REQUEST_TYPES[typeCode];
      if (!type) fail("UNKNOWN_REQUEST_TYPE", "نوع الطلب غير معتمد.");
      for (const field of type.requiredFields) {
        const value = fields?.[field];
        if (value === undefined || value === null || String(value).trim() === "") {
          fail("MISSING_FIELD", `الحقل الإلزامي «${field}» مطلوب لطلب «${type.name}».`);
        }
      }
      const cleanFields = {};
      for (const field of [...type.requiredFields, ...type.optionalFields]) {
        if (fields?.[field] !== undefined) cleanFields[field] = fields[field];
      }
      const cleanAttachments = validateAttachments(type, attachments);
      const submittedAt = now().toISOString();
      const request = {
        id: idGen(),
        trackingNumber: await generateTrackingNumber(),
        typeCode: type.code,
        typeName: type.name,
        processingBody: type.processingBody,
        requesterId,
        requesterDepartmentId,
        fields: cleanFields,
        attachments: cleanAttachments,
        status: REQUEST_STATUS.UNDER_REVIEW,
        statusLabel: REQUEST_STATUS_LABELS[REQUEST_STATUS.UNDER_REVIEW],
        submittedAt,
        history: [
          {
            event: "submitted",
            status: REQUEST_STATUS.UNDER_REVIEW,
            at: submittedAt,
            by: requesterId,
          },
        ],
      };
      return store.insert(request);
    },

    /** طلبات المستخدم مرتبة بالأحدث — لا يرى أحد طلبات غيره من هنا. */
    async listMyRequests(requesterId) {
      const mine = await store.listByRequester(requesterId);
      return mine.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    },

    /**
     * تفاصيل طلب بمرفقاته وسجل حالاته. المالك يرى طلبه؛ جهة المعالجة
     * المخولة (isAuthorizedProcessor) تراه؛ غيرهما يُرفض كأنه غير موجود
     * حتى لا يتسرب وجود الطلب.
     */
    async getRequest({ requesterId, requestId, isAuthorizedProcessor = false }) {
      const request = await store.getById(requestId);
      if (!request || (request.requesterId !== requesterId && !isAuthorizedProcessor)) {
        fail("REQUEST_NOT_FOUND", "الطلب غير موجود.");
      }
      return request;
    },

    /** سحب طلب لم يُبت فيه بعد فقط، مع تسجيل السحب وسببه إن وُجد. */
    async withdrawRequest({ requesterId, requestId, reason = null }) {
      const request = await store.getById(requestId);
      if (!request || request.requesterId !== requesterId) {
        fail("REQUEST_NOT_FOUND", "الطلب غير موجود.");
      }
      if (request.status !== REQUEST_STATUS.UNDER_REVIEW) {
        fail("REQUEST_ALREADY_DECIDED", "لا يمكن سحب طلب تم البت فيه أو سحبه سابقاً.");
      }
      const at = now().toISOString();
      request.status = REQUEST_STATUS.WITHDRAWN;
      request.statusLabel = REQUEST_STATUS_LABELS[REQUEST_STATUS.WITHDRAWN];
      request.history.push({
        event: "withdrawn",
        status: REQUEST_STATUS.WITHDRAWN,
        at,
        by: requesterId,
        reason: reason ? String(reason).trim() : null,
      });
      return store.update(request);
    },
  };
}
