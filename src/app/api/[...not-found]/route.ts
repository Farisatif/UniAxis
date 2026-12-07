/**
 * مسار التقاط للمسارات غير الموجودة تحت /api.
 * المسارات المحددة (مثل /api/health) لها الأولوية في Next.js،
 * فيصل إلى هنا فقط ما لا يطابق أي مسار — فيعيد 404 NOT_FOUND بالغلاف الموحد
 * بدل صفحة 404 الافتراضية. يغطي كل الطرق: GET وPOST وPUT وPATCH وDELETE.
 */
import type { NextRequest } from "next/server";
import { notFound } from "@/lib/errors/app-error";
import { buildErrorResponse } from "@/lib/errors/error-handler";
import { getRequestId } from "@/lib/errors/request-id";

function handleNotFound(request: NextRequest) {
  return buildErrorResponse(notFound(), {
    requestId: getRequestId(request),
    method: request.method,
    path: request.nextUrl.pathname,
  });
}

export function GET(request: NextRequest) {
  return handleNotFound(request);
}

export function POST(request: NextRequest) {
  return handleNotFound(request);
}

export function PUT(request: NextRequest) {
  return handleNotFound(request);
}

export function PATCH(request: NextRequest) {
  return handleNotFound(request);
}

export function DELETE(request: NextRequest) {
  return handleNotFound(request);
}
