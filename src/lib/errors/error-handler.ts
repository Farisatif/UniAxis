/**
 * المعالج المركزي للأخطاء في App Router.
 * في App Router لا توجد سلسلة وسائط بأسلوب Express، فالمعالج المركزي هنا
 * غلاف (wrapper) يلتقط أخطاء معالجات المسارات — المتزامنة وغير المتزامنة —
 * ويحوّلها إلى الاستجابة الموحدة، لا وسيط في نهاية سلسلة.
 *
 * غلاف الخطأ الموحد (مهمة 3.4.3):
 *   { success: false, error: { code, httpStatus, message, details? }, requestId }
 * - httpStatus في الجسم يطابق رمز HTTP في الترويسة.
 * - message واضحة للمستخدم بلا أي تفاصيل داخلية (لا stack ولا SQL ولا أسماء جداول).
 * - details تُرفَق لكل حقل فقط في 422.
 * - التفاصيل الفنية في السجلات الداخلية فقط، وتربطها requestId.
 *
 * غلاف النجاح الموحد (مهمة 3.4.3):
 *   { success: true, code, message, data, meta: { requestId, timestamp, ...pagination } }
 * - 204 بلا جسم إطلاقاً.
 */
import { NextRequest, NextResponse } from "next/server";
import { AppError, type ValidationDetail } from "./app-error";
import { SUCCESS_CODES, type SuccessCode } from "./error-codes";
import { logError, type ErrorLogContext } from "./error-logger";
import { generateRequestId, getRequestId, REQUEST_ID_HEADER } from "./request-id";

/** جسم استجابة الخطأ الموحد. */
export interface ErrorResponseBody {
  success: false;
  error: {
    code: string;
    httpStatus: number;
    message: string;
    details?: ValidationDetail[];
  };
  requestId: string;
}

/** جسم استجابة النجاح الموحد. */
export interface SuccessResponseBody<T> {
  success: true;
  code: SuccessCode;
  message: string;
  data: T;
  meta: {
    requestId: string;
    timestamp: string;
    total?: number;
    page?: number;
    pageSize?: number;
  };
}

/** تحويل أي خطأ إلى AppError: المعروف كما هو، والمجهول إلى 500 INTERNAL_ERROR. */
function toAppError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }
  // JSON مكسور بنيوياً من request.json() يصل كـ SyntaxError.
  if (error instanceof SyntaxError || (error instanceof Error && error.name === "SyntaxError")) {
    return new AppError("BAD_REQUEST", { cause: error });
  }
  return new AppError("INTERNAL_ERROR", { cause: error });
}

/**
 * بناء استجابة الخطأ الموحدة من أي خطأ، مع تسجيله داخلياً.
 * لا يكشف الجسم أبداً stack أو SQL أو أسماء جداول أو كلمات مرور أو رموز جلسات.
 */
export function buildErrorResponse(error: unknown, context: ErrorLogContext): NextResponse {
  const appError = toAppError(error);
  // يُسجَّل الخطأ الأصلي (لا المحوَّل) لتحتفظ السجلات باسم الخطأ وstack عند الحاجة.
  logError(error, context);
  const body: ErrorResponseBody = {
    success: false,
    error: {
      code: appError.code,
      httpStatus: appError.httpStatus,
      message: appError.message,
      ...(appError.details ? { details: appError.details } : {}),
    },
    requestId: context.requestId,
  };
  const response = NextResponse.json(body, { status: appError.httpStatus });
  response.headers.set(REQUEST_ID_HEADER, context.requestId);
  return response;
}

export interface WithErrorHandlerOptions {
  /**
   * استخراج معرّف المستخدم من الطلب عند توفر المصادقة مستقبلاً.
   * لا مصادقة حالياً في المشروع، فالافتراضي anonymous.
   * فشل الاستخراج لا يكسر الطلب؛ يُسجَّل المستخدم مجهولاً.
   */
  getUserId?: (request: NextRequest) => string | undefined | Promise<string | undefined>;
}

/**
 * غلاف معالج مسار: يلتقط كل خطأ يرميه المعالج (متزامناً كان أو غير متزامن)
 * ويعيده بالغلاف الموحد، ويضع ترويسة x-request-id على كل استجابة
 * (نجاحاً كانت أو خطأً). استجابات النجاح تمر كما هي دون إعادة تغليف.
 */
export function withErrorHandler<
  TContext = { params: Promise<Record<string, string | string[]>> },
>(
  handler: (request: NextRequest, context: TContext) => Promise<Response> | Response,
  options: WithErrorHandlerOptions = {},
): (request: NextRequest, context: TContext) => Promise<Response> {
  return async (request, context) => {
    const requestId = getRequestId(request);
    let userId: string | undefined;
    try {
      userId = await options.getUserId?.(request);
    } catch {
      userId = undefined;
    }
    const logContext: ErrorLogContext = {
      requestId,
      method: request.method,
      path: request.nextUrl.pathname,
      userId,
    };
    try {
      const response = await handler(request, context);
      response.headers.set(REQUEST_ID_HEADER, requestId);
      return response;
    } catch (error) {
      return buildErrorResponse(error, logContext);
    }
  };
}

export interface SuccessOptions {
  /** معرّف طلب يُستخدم في meta والترويسة؛ يُولَّد جديداً عند غيابه. */
  requestId?: string;
  /** رسالة نجاح بديلة عن رسالة الجدول الافتراضية. */
  message?: string;
  /** بيانات ترقيم الصفحات تُضمَّن في meta عند وجودها. */
  pagination?: { total: number; page: number; pageSize: number };
}

function buildSuccessResponse<T>(
  code: Extract<SuccessCode, "OK" | "CREATED">,
  data: T,
  options: SuccessOptions = {},
): NextResponse {
  const definition = SUCCESS_CODES[code];
  const requestId = options.requestId ?? generateRequestId();
  const body: SuccessResponseBody<T> = {
    success: true,
    code,
    message: options.message ?? definition.message ?? "",
    data,
    meta: {
      requestId,
      timestamp: new Date().toISOString(),
      ...(options.pagination ?? {}),
    },
  };
  const response = NextResponse.json(body, { status: definition.httpStatus });
  response.headers.set(REQUEST_ID_HEADER, requestId);
  return response;
}

/** استجابة نجاح 200 OK بالغلاف الموحد. */
export function successResponse<T>(data: T, options: SuccessOptions = {}): NextResponse {
  return buildSuccessResponse("OK", data, options);
}

/** استجابة نجاح 201 CREATED بالغلاف الموحد. */
export function createdResponse<T>(data: T, options: SuccessOptions = {}): NextResponse {
  return buildSuccessResponse("CREATED", data, options);
}

/** استجابة 204 NO_CONTENT — بلا جسم إطلاقاً. */
export function noContentResponse(): NextResponse {
  return new NextResponse(null, { status: SUCCESS_CODES.NO_CONTENT.httpStatus });
}
