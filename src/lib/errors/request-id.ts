/**
 * معرّف الطلب requestId: يربط استجابة الخطأ بالسجلات الداخلية.
 * الصيغة: req_<uuid> — مثال: req_3f6d2a1b-8c4e-4a1f-9b2d-7e5a6c8d9f01.
 * يُقرأ من ترويسة x-request-id إن أرسلها العميل أو الوسيط العام،
 * ويُولَّد جديداً عند غيابها. لا يحتوي أي بيانات شخصية.
 */

/** اسم الترويسة التي تحمل معرّف الطلب في الطلب والاستجابة. */
export const REQUEST_ID_HEADER = "x-request-id";

/** توليد معرّف طلب جديد. */
export function generateRequestId(): string {
  return `req_${crypto.randomUUID()}`;
}

/** قراءة معرّف الطلب من ترويسات طلب، أو توليد جديد عند غيابه أو فراغه. */
export function getRequestId(request: { headers: Pick<Headers, "get"> }): string {
  const incoming = request.headers.get(REQUEST_ID_HEADER)?.trim();
  return incoming ? incoming : generateRequestId();
}
